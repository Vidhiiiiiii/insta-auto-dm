import crypto from 'node:crypto';

const API_BASE_URL = (process.env.API_BASE_URL || 'https://graph.instagram.com').replace(/\/$/, '');
const GRAPH_API_VERSION = process.env.GRAPH_API_VERSION || 'v21.0';

/**
 * Verifies Meta's X-Hub-Signature-256 header against the raw request body.
 */
export function verifyWebhookSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) return true;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

  const expectedHash = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');

  const receivedHash = signatureHeader.slice('sha256='.length);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  const receivedBuf = Buffer.from(receivedHash, 'hex');

  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Sends a request to the Meta / Instagram Graph API.
 */
async function graphRequest(path, method = 'GET', body = null) {
  const token = process.env.ACCESS_TOKEN;
  if (!token) {
    throw new Error('Missing ACCESS_TOKEN in environment variables');
  }

  const url = `${API_BASE_URL}/${GRAPH_API_VERSION}/${path.replace(/^\//, '')}`;
  const options = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errMsg = data?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Graph API error (${method} ${path}): ${errMsg}`);
  }

  return data;
}

/**
 * Checks whether an Instagram-scoped user (IGSID) follows the business account.
 * Returns true, false, or null if the field is unavailable.
 */
export async function checkUserFollowsBusiness(userIgsid) {
  if (!userIgsid) return null;
  try {
    const data = await graphRequest(`${userIgsid}?fields=is_user_follow_business,username`);
    if (typeof data.is_user_follow_business === 'boolean') {
      return data.is_user_follow_business;
    }
    return null;
  } catch (err) {
    console.warn(`[FollowCheck] Could not verify follower status for ${userIgsid}:`, err.message);
    return null;
  }
}

function buildFollowGateTemplate(profileUrl) {
  return {
    attachment: {
      type: 'template',
      payload: {
        template_type: 'button',
        text: 'Hey! This PDF is only for followers. Follow my account first, then tap "I Followed - Send PDF" below.',
        buttons: [
          {
            type: 'web_url',
            url: profileUrl,
            title: 'Follow Account',
          },
          {
            type: 'postback',
            title: 'I Followed - Send PDF',
            payload: 'CHECK_FOLLOW_AND_SEND_PDF',
          },
        ],
      },
    },
  };
}

/**
 * Sends a plain-text Private Reply to a specific comment (allowed once within 7 days).
 */
export async function sendPrivateReplyText(commentId, text) {
  const igUserId = process.env.IG_USER_ID;
  return graphRequest(`${igUserId}/messages`, 'POST', {
    recipient: { comment_id: commentId },
    message: { text },
  });
}

/**
 * Sends a Follow-Gate button template as a Private Reply to a comment.
 */
export async function sendPrivateReplyFollowGate(commentId, profileUrl) {
  const igUserId = process.env.IG_USER_ID;
  return graphRequest(`${igUserId}/messages`, 'POST', {
    recipient: { comment_id: commentId },
    message: buildFollowGateTemplate(profileUrl),
  });
}

/**
 * Sends a plain-text Direct Message to an IGSID (inside 24h messaging window).
 */
export async function sendDirectMessageText(recipientId, text) {
  const igUserId = process.env.IG_USER_ID;
  return graphRequest(`${igUserId}/messages`, 'POST', {
    recipient: { id: recipientId },
    message: { text },
  });
}

/**
 * Sends the Follow-Gate button template to an IGSID inside an open DM conversation.
 */
export async function sendDirectMessageFollowGate(recipientId, profileUrl) {
  const igUserId = process.env.IG_USER_ID;
  return graphRequest(`${igUserId}/messages`, 'POST', {
    recipient: { id: recipientId },
    message: buildFollowGateTemplate(profileUrl),
  });
}

/**
 * Posts a public reply under a comment.
 */
export async function replyToComment(commentId, message) {
  const url = `${commentId}/replies`;
  return graphRequest(url, 'POST', { message });
}
