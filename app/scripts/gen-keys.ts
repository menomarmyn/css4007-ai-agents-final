import { randomBytes } from "node:crypto";
import webpush from "web-push";
const v = webpush.generateVAPIDKeys();
console.log(`APP_SECRET=${randomBytes(32).toString("base64url")}`);
console.log(`VAPID_PUBLIC_KEY=${v.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${v.privateKey}`);
