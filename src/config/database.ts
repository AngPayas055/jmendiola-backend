import mongoose from "mongoose";

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing");
  await mongoose.connect(uri);
}

export function startupHint(error: unknown): string {
  if (!process.env.MONGODB_URI) return "Set MONGODB_URI in the service environment.";
  const err = error as Error & {
    code?: number;
    reason?: { servers?: Map<string, { error?: Error | null }> };
  };
  // Inspect driver details locally. Never log raw messages, hosts or credentials.
  const details = [err.message, err.cause, err.code];
  if (error instanceof mongoose.Error.MongooseServerSelectionError) {
    for (const server of err.reason?.servers?.values() ?? []) {
      details.push(server.error, server.error?.cause);
    }
  }
  const diagnostic = details.join(" ");
  if (err.code === 18 || /authentication failed|bad auth/i.test(diagnostic))
    return "Check the Atlas database username and password in MONGODB_URI.";
  if (err.code === 13) return "Check database permissions for the portfolio and stats collections.";
  if (/ENOTFOUND|EAI_AGAIN|querySrv|queryTxt/i.test(diagnostic))
    return "DNS lookup failed. Check the Atlas hostname and cluster status.";
  if (err.name === "MongoParseError") return "Check MONGODB_URI syntax and password encoding.";
  if (err.name === "MongooseServerSelectionError")
    return "No MongoDB server selected. Check Atlas IP access for Render outbound ranges, cluster availability and TLS.";
  return "Check MongoDB connection settings.";
}
