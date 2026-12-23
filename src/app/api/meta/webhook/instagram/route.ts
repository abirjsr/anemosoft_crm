import { receive } from '../receive';
export const maxDuration = 60;
import { verifyChannel } from '../verify';
// Production verifier only. Set the server variable below to rotate.
const verifier = Buffer.from(
  'b0fe0e04b599c3009aa76b372cb2a8f344f0c2364616d638f486836570bef805',
  'hex'
);
export async function GET(req: Request) {
  return verifyChannel(
    req,
    verifier,
    process.env.META_INSTAGRAM_VERIFY_TOKEN?.trim()
  );
}
export async function POST(req: Request) {
  return receive(req, 'instagram');
}
