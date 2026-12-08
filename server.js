import 'dotenv/config';
import express from 'express';
import {
  verifyWebhookSignature,
  checkUserFollowsBusiness,
  sendPrivateReplyText,
  sendPrivateReplyFollowGate,
  sendDirectMessageText,
  sendDirectMessageFollowGate,
  replyToComment,
} from './instagramApi.js';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Keep a bounded in-memory set of processed comment IDs to prevent duplicate replies
const processedComments = new Set();
const MAX_CACHE_SIZE = 5000;

function markCommentProcessed(commentId) {
  if (processedComments.size >= MAX_CACHE_SIZE) {
    const firstKey = processedComments.values().next().value;
    processedComments.delete(firstKey);
  }
  processedComments.add(commentId);
}

function matchesTriggerKeywords(commentText) {
  const raw = (process.env.TRIGGER_KEYWORDS || '').trim();
  if (!raw) return true; // Empty = trigger on all comments

  const keywords = raw
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  if (keywords.length === 0) return true;
  const lowerText = (commentText || '').toLowerCase();
  return keywords.some((kw) => lowerText.includes(kw));
}

function getPdfMessage() {
  const pdfLink = process.env.PDF_LINK || '';
  return `Hey! Here is the PDF link you requested:\n${pdfLink}`;
}

// Capture rawBody for Meta X-Hub-Signature-256 verification
app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'insta-auto-dm',
    followGateEnabled: process.env.REQUIRE_FOLLOW === 'true',
  });
});

// Meta Webhook Verification Endpoint
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.VERIFY_TOKEN) {
    console.log('[Webhook] Verified successfully');
    return res.status(200).send(challenge);
  }

  console.warn('[Webhook] Verification failed');
  return res.sendStatus(403);
});

// Meta Webhook Event Receiver
app.post('/webhook', async (req, res) => {
  const signature = req.get('X-Hub-Signature-256');
  const isValid = verifyWebhookSignature(req.rawBody, signature, process.env.APP_SECRET);

  if (!isValid) {
    console.warn('[Webhook] Invalid signature');
    return res.sendStatus(403);
  }

  // Acknowledge immediately so Meta does not retry due to timeout
  res.sendStatus(200);

  const body = req.body;
  if (body?.object !== 'instagram') return;

  for (const entry of body.entry || []) {
    // 1. Handle comment events
    for (const change of entry.changes || []) {
      if (change.field === 'comments') {
        await handleCommentEvent(change.value).catch((err) => {
          console.error('[CommentHandler] Error:', err.message);
        });
      }
    }

    // 2. Handle DM postback events (when user taps "I Followed - Send PDF")
    for (const messagingEvent of entry.messaging || []) {
      if (messagingEvent.postback?.payload === 'CHECK_FOLLOW_AND_SEND_PDF') {
        await handleFollowPostback(messagingEvent).catch((err) => {
          console.error('[PostbackHandler] Error:', err.message);
        });
      }
    }
  }
});

async function handleCommentEvent(value) {
  const commentId = value?.id;
  const commentText = value?.text || '';
  const commenterId = value?.from?.id;
  const mediaId = value?.media?.id;

  if (!commentId) return;
  if (commenterId && commenterId === process.env.IG_USER_ID) return; // Ignore own replies
  if (processedComments.has(commentId)) return;

  const targetMediaId = (process.env.TARGET_MEDIA_ID || '').trim();
  if (targetMediaId && mediaId !== targetMediaId) return;

  if (!matchesTriggerKeywords(commentText)) return;

  markCommentProcessed(commentId);
  console.log(`[Comment] Processing comment ${commentId} from ${value?.from?.username || commenterId}`);

  const requireFollow = process.env.REQUIRE_FOLLOW === 'true';
  const profileUrl = process.env.INSTAGRAM_PROFILE_URL || 'https://www.instagram.com/';

  if (!requireFollow) {
    await sendPrivateReplyText(commentId, getPdfMessage());
  } else {
    const isFollowing = await checkUserFollowsBusiness(commenterId);
    if (isFollowing === true) {
      await sendPrivateReplyText(commentId, getPdfMessage());
    } else {
      await sendPrivateReplyFollowGate(commentId, profileUrl);
    }
  }

  const publicReply = (process.env.PUBLIC_COMMENT_REPLY || '').trim();
  if (publicReply) {
    await replyToComment(commentId, publicReply).catch((err) => {
      console.warn('[PublicReply] Failed:', err.message);
    });
  }
}

async function handleFollowPostback(event) {
  const senderId = event?.sender?.id;
  if (!senderId) return;

  console.log(`[Postback] Checking follow status for user ${senderId}`);
  const isFollowing = await checkUserFollowsBusiness(senderId);

  if (isFollowing === true) {
    await sendDirectMessageText(senderId, getPdfMessage());
  } else {
    const profileUrl = process.env.INSTAGRAM_PROFILE_URL || 'https://www.instagram.com/';
    await sendDirectMessageFollowGate(senderId, profileUrl);
  }
}

app.listen(PORT, () => {
  console.log(`insta-auto-dm server running on port ${PORT}`);
});
