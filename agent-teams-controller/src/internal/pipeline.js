// A team's access to the systems the user connected. The app decides what is
// allowed and holds the credentials; this only passes requests to it.
const { requestJson, resolveControlBaseUrls } = require('./controlApiClient.js');

// Long enough for a person to answer an approval question.
const ACTION_TIMEOUT_MS = 6 * 60 * 1000;

function pipelineUrl(context) {
  return `/api/teams/${encodeURIComponent(context.teamName)}/pipeline`;
}

// Only the first address: trying another after a timeout could do an action twice.
function baseUrl(context) {
  return resolveControlBaseUrls(context)[0];
}

async function getAccess(context) {
  return requestJson(baseUrl(context), pipelineUrl(context));
}

async function runAction(context, flags = {}) {
  return requestJson(baseUrl(context), pipelineUrl(context), {
    method: 'POST',
    body: {
      connection: flags.connection,
      action: flags.action,
      repository: flags.repository,
      params: flags.params || {},
    },
    timeoutMs: ACTION_TIMEOUT_MS,
  });
}

module.exports = { getAccess, runAction };
