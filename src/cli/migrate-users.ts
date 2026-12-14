import "dotenv/config";
import mongoose from "mongoose";
import { User } from "../models/user";
import { normalizeEmail } from "../services/admin";

async function migrate() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Missing database configuration");
  await mongoose.connect(uri, { autoCreate: false, autoIndex: false });
  await User.createIndexes();
  const legacy = mongoose.connection.collection<{ _id: string; salt: string; passwordHash: string }>("adminaccounts");
  let copied = 0;
  for await (const account of legacy.find({})) {
    const email = normalizeEmail(account._id);
    if (!email || !account.salt || !account.passwordHash) throw new Error("Invalid account");
    const result = await User.updateOne({ email }, {
      $setOnInsert: { email, role: "user", salt: account.salt, passwordHash: account.passwordHash, createdAt: new Date() },
    }, { upsert: true, timestamps: false });
    if (result.upsertedCount) {
      const saved = await User.findOne({ email }).lean();
      if (!saved || saved.role !== "user" || saved.passwordHash !== account.passwordHash || saved.salt !== account.salt)
        throw new Error("Migration verification failed");
      copied++;
    }
  }
  console.log("Accounts copied and verified:", copied);
  console.log("Users:", await User.countDocuments(), "Admins:", await User.countDocuments({ role: "admin" }));
}

migrate().catch(error => {
  console.error("Migration failed", error.name, error.code);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
