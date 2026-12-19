import { createHash } from "node:crypto";
import { ContactLimit, ContactMessage } from "../models/contact";
import { User } from "../models/user";
import { mailConfigured, sendEmail } from "./email";

export type Submission = { name: string; email: string; message: string };

async function withinLimit(key: string, maximum: number) {
  const hour = Math.floor(Date.now() / 3600000);
  const window = await ContactLimit.findOneAndUpdate(
    { _id: hour + ":" + key },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((hour + 1) * 3600000) } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  return (window.count ?? 0) <= maximum;
}

async function notifyAdmins(input: Submission) {
  if (!mailConfigured()) return "failed";
  const admins = await User.find({ role: "admin" }, "email -_id").lean();
  if (!admins.length) return "failed";
  const body = [
    "New message from your portfolio contact form.",
    "Name: " + input.name,
    "Reply address (unverified): " + input.email,
    "", input.message,
  ].join("\n");
  const results = await Promise.allSettled(admins.map(({ email }) =>
    sendEmail(email, "New portfolio message", body, input.email)
  ));
  const sent = results.filter(result => result.status === "fulfilled").length;
  return sent === admins.length ? "sent" : sent ? "partial" : "failed";
}

export async function submitMessage(input: Submission, visitKey?: string) {
  const key = createHash("sha256").update(input.email).digest("hex");
  if (!await withinLimit(key, 5) || !await withinLimit("all", 100)) return false;
  const saved = await ContactMessage.create({ ...input, visitKey });
  // A saved message remains available even if the mail provider is unavailable.
  const notification = await notifyAdmins(input).catch(() => "failed");
  if (notification !== "sent") console.warn("Contact notification incomplete", saved.id);
  try {
    await ContactMessage.updateOne({ _id: saved._id }, { $set: { notification } });
  } catch {
    console.error("Could not update contact notification status", saved.id);
  }
  return true;
}

export async function listMessages(before?: string) {
  const messages = await ContactMessage.find(before ? { _id: { $lt: before } } : {},
    "name email message createdAt notification").sort({ _id: -1 }).limit(21).lean();
  return { messages: messages.slice(0, 20), next: messages.length > 20 ? messages[19]._id : null };
}
