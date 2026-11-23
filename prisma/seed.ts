import { readFileSync } from "fs";
import { resolve } from "path";
import {
  PrismaClient,
  type ApplicationStatus,
} from "@prisma/client";

const prisma = new PrismaClient();

type SeedApp = {
  company: string;
  role: string;
  status: ApplicationStatus;
  url: string | null;
  notes: string | null;
  appliedDaysAgo: number | null;
  createdDaysAgo: number;
};

const SEEDS: SeedApp[] = [
  {
    company: "SeedCo-Northwind",
    role: "Software Engineer",
    status: "WISHLIST",
    url: "https://boards.greenhouse.io/northwind/jobs/1",
    notes: "Looks like a strong TypeScript team.",
    appliedDaysAgo: null,
    createdDaysAgo: 2,
  },
  {
    company: "SeedCo-Initech",
    role: "Frontend Developer",
    status: "WISHLIST",
    url: null,
    notes: "Need a referral before applying.",
    appliedDaysAgo: null,
    createdDaysAgo: 5,
  },
  {
    company: "SeedCo-Umbrella",
    role: "Platform Engineer",
    status: "WISHLIST",
    url: "https://jobs.ashbyhq.com/umbrella/platform",
    notes: null,
    appliedDaysAgo: null,
    createdDaysAgo: 8,
  },
  {
    company: "SeedCo-Hooli",
    role: "Full Stack Engineer",
    status: "APPLIED",
    url: "https://www.linkedin.com/jobs/view/hooli-fullstack",
    notes: "Submitted via LinkedIn Easy Apply.",
    appliedDaysAgo: 4,
    createdDaysAgo: 6,
  },
  {
    company: "SeedCo-Pied Piper",
    role: "Backend Engineer",
    status: "APPLIED",
    url: "https://jobs.lever.co/piedpiper/backend",
    notes: "Cover letter mentioned compression work.",
    appliedDaysAgo: 9,
    createdDaysAgo: 11,
  },
  {
    company: "SeedCo-Massive Dynamic",
    role: "Site Reliability Engineer",
    status: "APPLIED",
    url: null,
    notes: "Applied on the company site; no public listing.",
    appliedDaysAgo: 14,
    createdDaysAgo: 16,
  },
  {
    company: "SeedCo-Wayne Enterprises",
    role: "Staff Engineer",
    status: "INTERVIEW",
    url: "https://careers.wayneenterprises.example/staff",
    notes: "Phone screen Thursday. Ask about on-call.",
    appliedDaysAgo: 18,
    createdDaysAgo: 21,
  },
  {
    company: "SeedCo-Stark Industries",
    role: "React Engineer",
    status: "INTERVIEW",
    url: "https://jobs.ashbyhq.com/stark/react",
    notes: "Onsite loop next week. Prepare system design.",
    appliedDaysAgo: 12,
    createdDaysAgo: 15,
  },
  {
    company: "SeedCo-Oscorp",
    role: "Data Engineer",
    status: "INTERVIEW",
    url: null,
    notes: "Recruiter: Sam. Take-home due Friday.",
    appliedDaysAgo: 7,
    createdDaysAgo: 10,
  },
  {
    company: "SeedCo-Wonka Industries",
    role: "Product Engineer",
    status: "OFFER",
    url: "https://boards.greenhouse.io/wonka/jobs/42",
    notes: "Verbal offer. Waiting on written comp.",
    appliedDaysAgo: 28,
    createdDaysAgo: 32,
  },
  {
    company: "SeedCo-Acme Aerospace",
    role: "Infrastructure Engineer",
    status: "OFFER",
    url: "https://jobs.lever.co/acme-aerospace/infra",
    notes: "Offer expires in 10 days.",
    appliedDaysAgo: 22,
    createdDaysAgo: 25,
  },
  {
    company: "SeedCo-Globex",
    role: "iOS Engineer",
    status: "REJECTED",
    url: "https://boards.greenhouse.io/globex/jobs/99",
    notes: "Rejected after recruiter screen.",
    appliedDaysAgo: 20,
    createdDaysAgo: 24,
  },
  {
    company: "SeedCo-Soylent",
    role: "Machine Learning Engineer",
    status: "REJECTED",
    url: null,
    notes: "No response after onsite.",
    appliedDaysAgo: 35,
    createdDaysAgo: 40,
  },
];

function loadEnvFile(file: string, override: boolean) {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return;
  }

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (override || process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function daysAgo(days: number) {
  const date = new Date();
  date.setUTCHours(12, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - days);
  return date;
}

function looksLikeCloudDatabase(url: string) {
  const host = url.toLowerCase();
  if (host.includes("localhost") || host.includes("127.0.0.1")) {
    return false;
  }
  return /neon\.tech|supabase\.co|amazonaws\.com|azure|prisma\.io|vercel|railway|render\.com|fly\.io|planetscale|digitalocean|cloud\.google/.test(
    host
  );
}

async function main() {
  loadEnvFile(resolve(process.cwd(), ".env"), false);
  loadEnvFile(resolve(process.cwd(), ".env.local"), true);

  const seedEmail = process.env.SEED_USER_EMAIL?.trim().toLowerCase();
  let userId = process.env.SEED_USER_ID?.trim();
  if (!userId && seedEmail) {
    const user = await prisma.user.findUnique({
      where: { email: seedEmail },
      select: { id: true },
    });
    if (!user) {
      console.error(
        `No user found with email ${seedEmail}. Sign up first, then run npm run seed.`
      );
      process.exit(1);
    }
    userId = user.id;
  }
  if (!userId) {
    console.error(
      "Set SEED_USER_EMAIL (recommended) or SEED_USER_ID in .env.local"
    );
    process.exit(1);
  }

  if (
    process.env.NODE_ENV === "production" &&
    process.env.SEED_ALLOW_PRODUCTION !== "true"
  ) {
    console.error(
      "Refusing to seed because NODE_ENV=production. Set SEED_ALLOW_PRODUCTION=true to override."
    );
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (
    looksLikeCloudDatabase(databaseUrl) &&
    process.env.SEED_ALLOW_PRODUCTION !== "true"
  ) {
    console.error(
      "Refusing to seed a non-local DATABASE_URL. Set SEED_ALLOW_PRODUCTION=true to override."
    );
    process.exit(1);
  }

  const deleted = await prisma.application.deleteMany({
    where: {
      userId,
      company: { startsWith: "SeedCo-" },
    },
  });

  await prisma.application.createMany({
    data: SEEDS.map((item) => ({
      userId,
      company: item.company,
      role: item.role,
      url: item.url,
      notes: item.notes,
      status: item.status,
      appliedAt:
        item.appliedDaysAgo == null ? null : daysAgo(item.appliedDaysAgo),
      createdAt: daysAgo(item.createdDaysAgo),
    })),
  });

  console.log(
    `Deleted ${deleted.count}, created ${SEEDS.length} for ${userId}`
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
