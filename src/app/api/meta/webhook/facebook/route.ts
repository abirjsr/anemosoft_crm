import { receive } from '../receive';
export const maxDuration = 60;
import { verifyChannel } from '../verify';
// Production verifier only. Set the server variable below to rotate.
const verifier = Buffer.from(
  '50bc3e08b24e1090461c681fb847cf4af221ec7b0bc49f5847055bdf8f805db6',
  'hex'
);
export async function GET(req: Request) {
  return verifyChannel(
    req,
    verifier,
    process.env.META_FACEBOOK_VERIFY_TOKEN?.trim()
  );
}
export async function POST(req: Request) {
  return receive(req, 'page');
}
