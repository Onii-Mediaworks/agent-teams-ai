import { WEB_REMOTE_ROUTES } from '../../contracts';

const STYLE = `body{font:16px system-ui,sans-serif;background:#121218;color:#e8e8ee;display:grid;place-items:center;min-height:100vh;margin:0}
main{width:min(20rem,90vw);display:grid;gap:.75rem}
form{display:grid;gap:.75rem}
input,button,a.button{font:inherit;padding:.7rem;border-radius:.5rem;border:1px solid #3a3a48;background:#1c1c26;color:inherit}
button,a.button{background:#4f46e5;border:0;cursor:pointer;text-align:center;text-decoration:none}
p{color:#f87171;margin:0;min-height:1.2em}`;

function page(body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · Agent Teams</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;
}

/** `message` is always one of our own sentences, never anything a visitor sent. */
export function loginPage(
  offers: { token: boolean; password: boolean; oidc: boolean },
  message = ''
): string {
  const password = `<form method="post" action="${WEB_REMOTE_ROUTES.login}">
<label for="username">User name</label>
<input id="username" name="username" autocomplete="username" required>
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required>
<button type="submit">Sign in</button></form>`;
  const token = `<form method="post" action="${WEB_REMOTE_ROUTES.login}">
<label for="token">Access token</label>
<input id="token" name="token" type="password" autocomplete="current-password" required>
<button type="submit">Sign in</button></form>`;
  const parts = [
    offers.oidc
      ? `<a class="button" href="${WEB_REMOTE_ROUTES.oidc}">Sign in with your provider</a>`
      : '',
    offers.password ? password : '',
    offers.token ? token : '',
  ].filter(Boolean);
  const none = '<span>Open this page through your sign-in proxy.</span>';
  return page(`<h1>Agent Teams</h1><p>${message}</p>${parts.join('') || none}`);
}

/**
 * Browsers hold back a same-site cookie while following a redirect that started at
 * another site, so after the provider sends someone back, this page moves them on.
 */
export function continuePage(): string {
  return page(
    '<meta http-equiv="refresh" content="0;url=/"><a class="button" href="/">Continue</a>'
  );
}
