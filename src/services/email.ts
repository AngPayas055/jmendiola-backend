import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

export function mailConfigured() {
  return ["AWS_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY", "AWS_REGION", "AWS_SENDER"]
    .every(key => Boolean(process.env[key]?.trim()));
}

export async function sendLoginCode(email: string, code: string, purpose: "register" | "reset" | "login") {
  const action = { register: "registration", reset: "password reset", login: "sign-in" }[purpose];
  return sendEmail(email, "Portfolio dashboard " + action, [
    "Your one-time portfolio " + action + " code is " + code + ".",
    "It expires in 10 minutes. Do not share it.",
    "If you did not request this code, ignore this email.",
  ].join("\n\n"));
}

export async function sendEmail(email: string, subject: string, body: string, replyTo?: string) {
  const client = new SESClient({
    region: process.env.AWS_REGION!,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
    },
  });
  try {
    await client.send(new SendEmailCommand({
      Source: process.env.AWS_SENDER!,
      Destination: { ToAddresses: [email] },
      ReplyToAddresses: replyTo ? [replyTo] : undefined,
      Message: {
        Subject: { Data: subject, Charset: "UTF-8" },
        Body: { Text: { Data: body, Charset: "UTF-8" } },
      },
    }));
  } finally {
    client.destroy();
  }
}
