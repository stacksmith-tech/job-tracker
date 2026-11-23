"use server";

import { revalidatePath } from "next/cache";
import { createApiTokenRecord } from "@/lib/api-token";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";

export type CreateTokenResult =
  | {
      ok: true;
      token: string;
      record: { id: string; name: string; prefix: string };
    }
  | { ok: false; error: string };

export async function createExtensionToken(
  name: string
): Promise<CreateTokenResult> {
  const userId = await requireUserId();
  try {
    const created = await createApiTokenRecord(userId, name);
    revalidatePath("/settings/profile");
    return {
      ok: true,
      token: created.token,
      record: { id: created.id, name: created.name, prefix: created.prefix },
    };
  } catch (error) {
    console.error("Failed to create API token", error);
    return { ok: false, error: "Could not create extension token." };
  }
}

export async function revokeExtensionToken(id: string) {
  const userId = await requireUserId();
  await prisma.apiToken.deleteMany({
    where: { id, userId },
  });
  revalidatePath("/settings/profile");
}
