import { Portfolio } from "../models/portfolio";

const fields = {
  about: ["kind", "label", "value"],
  experiences: ["company", "role", "period", "description", "tech"],
  projects: ["title", "link", "image", "description", "tech"],
  skills: ["name"],
  services: ["kind", "name", "price", "summary", "features", "icon"],
  contact: ["kind", "label", "value"],
};
type Section = keyof typeof fields;
type Row = Record<string, unknown>;

function text(value: unknown, max = 120) {
  return typeof value === "string" && !!value.trim() && value.length <= max && !value.includes("\0");
}

function url(value: unknown) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value) || value.length > 2048) return false;
  try {
    const link = new URL(value);
    return !!link.hostname && !link.username && !link.password;
  } catch {
    return false;
  }
}

function list(value: unknown) {
  return Array.isArray(value) && value.length <= 60 && value.every(item => text(item, 240));
}

function valid(section: Section, row: Row) {
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      Object.keys(row).some(key => !fields[section].includes(key))) return false;
  switch (section) {
    case "skills": return text(row.name);
    case "about":
      return (row.kind === "Heading" || row.kind === "Paragraph" ||
        (row.kind === "Fact" && text(row.label))) && text(row.value, 4000) &&
        (row.label === undefined || row.label === "" || text(row.label));
    case "contact":
      return text(row.label) && (row.kind === "Email"
        ? typeof row.value === "string" && row.value.length <= 254 &&
          /^[^\s@?#&]+@[^\s@?#&]+\.[^\s@?#&]+$/.test(row.value)
        : (row.kind === "Link" || row.kind === "CV") && url(row.value));
    case "experiences":
      return text(row.company) && text(row.role) && text(row.period) &&
        text(row.description, 4000) && list(row.tech);
    case "projects":
      return text(row.title) && url(row.link) && text(row.description, 4000) && list(row.tech) &&
        (row.image === undefined || row.image === "" || url(row.image) || (typeof row.image === "string" &&
          /^\/projects\/[\w. -]+$/.test(row.image)));
    case "services":
      return text(row.name) && (row.kind === "Solution" ||
        ((row.kind === "Package" || row.kind === "Maintenance") &&
          text(row.price) && list(row.features) && (row.features as string[]).length > 0)) &&
        (row.summary === undefined || row.summary === "" || text(row.summary, 4000)) &&
        (row.icon === undefined || text(row.icon)) &&
        (row.price === undefined || row.price === "" || text(row.price)) &&
        (row.features === undefined || list(row.features));
  }
}

export function getPortfolio() {
  return Portfolio.findById("main", Object.keys(fields).join(" ") + " revision -_id").lean();
}

export async function saveSection(section: Section, items: Row[], revision: number) {
  if (typeof section !== "string" || !Object.hasOwn(fields, section) ||
      !Number.isSafeInteger(revision) || revision < 0 || !Array.isArray(items) ||
      items.length > 150 || !items.every(item => valid(section, item))) return 400;

  // Legacy documents have no revision. Only modify the selected section.
  const filter = revision === 0
    ? { _id: "main", $or: [{ revision: 0 }, { revision: { $exists: false } }] }
    : { _id: "main", revision };
  try {
    const result = await Portfolio.updateOne(filter,
      { $set: { [section]: items }, $inc: { revision: 1 } },
      { upsert: revision === 0, setDefaultsOnInsert: false });
    return result.matchedCount || result.upsertedCount ? 204 : 409;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return 409;
    throw error;
  }
}
