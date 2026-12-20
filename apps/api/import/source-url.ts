const approvedHosts = new Set(['incompetech.com', 'www.incompetech.com', 'bensound.incompetech.com']);

export function validateSourceUrl(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    !approvedHosts.has(url.hostname) ||
    url.port ||
    url.username ||
    url.password
  ) {
    throw new Error('Source URL is outside the approved HTTPS hosts');
  }
  return url;
}
