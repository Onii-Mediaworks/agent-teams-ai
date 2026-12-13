/** Where the local control API is listening, for the authenticated web server to forward to. */
let port: number | null = null;

export function setControlEndpointPort(value: number | null): void {
  port = value;
}

export function getControlEndpointPort(): number | null {
  return port;
}
