// Creates an access token for the web UI. The app only ever receives its hash.
import { createHash, randomBytes } from 'node:crypto';

const token = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(token).digest('hex');

console.log(`Access token (keep it in your password manager; it is not saved):
  ${token}

Set this in the environment Agent Teams starts with:
  AGENT_TEAMS_WEB_UI_TOKEN_SHA256=${hash}`);
