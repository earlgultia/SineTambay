export const mediaServerUrl = import.meta.env.VITE_MEDIA_SERVER_URL?.replace(/\/$/, '') || ''

function pointsToLocalMachine(value: string) {
  try {
    const hostname = new URL(value).hostname.toLowerCase()
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
  } catch { return false }
}

export function mediaServerConnectionMessage() {
  if (!mediaServerUrl) return 'VITE_MEDIA_SERVER_URL is not set. Configure it in the frontend environment and redeploy.'
  if (import.meta.env.PROD && pointsToLocalMachine(mediaServerUrl)) {
    return 'VITE_MEDIA_SERVER_URL points to localhost. In a Vercel deployment, localhost means the visitor’s device. Deploy the media server separately, set this variable to its public HTTPS URL in Vercel, then redeploy the frontend.'
  }
  if (pointsToLocalMachine(mediaServerUrl)) {
    return `Cannot reach the media server at ${mediaServerUrl}. Create media-server/.env with the server credentials, then run npm run dev in media-server.`
  }
  return `Cannot reach the media server at ${mediaServerUrl}. Check that it is running and that its HTTPS URL and allowed web origin are configured.`
}
