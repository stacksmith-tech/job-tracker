import { describe, expect, it } from "vitest";
import { parseResumeText } from "@/lib/resume-profile";

const SAMPLE = `
Jane Marie Doe
Software Engineer
Seattle, WA
jane.doe@example.com
+1 (206) 555-0100
https://www.linkedin.com/in/janedoe
https://github.com/janedoe

Summary
Full-stack engineer with eight years of experience building web applications for hiring teams.

Skills
TypeScript, React, Node.js, PostgreSQL | Prisma

Experience
Acme Corp — Engineer
`.trim();

describe("parseResumeText heuristics", () => {
  it("fills name, email, phone, location, links, headline, summary, and skills", () => {
    const parsed = parseResumeText(SAMPLE);
    expect(parsed.fullName).toBe("Jane Marie Doe");
    expect(parsed.email).toBe("jane.doe@example.com");
    expect(parsed.phone).toMatch(/206/);
    expect(parsed.location).toBe("Seattle, WA");
    expect(parsed.linkedinUrl).toBe("https://www.linkedin.com/in/janedoe");
    expect(parsed.githubUrl).toBe("https://github.com/janedoe");
    expect(parsed.headline).toBe("Software Engineer");
    expect(parsed.summary).toMatch(/Full-stack engineer/i);
    expect(parsed.skills).toEqual(
      expect.arrayContaining(["TypeScript", "React", "Node.js", "PostgreSQL", "Prisma"])
    );
  });

  it("uses the line above the email as the name", () => {
    const parsed = parseResumeText(`
Contact
Alex Rivera
alex.rivera@jobs.example
`.trim());
    expect(parsed.fullName).toBe("Alex Rivera");
    expect(parsed.email).toBe("alex.rivera@jobs.example");
  });

  it("leaves missing fields null instead of inventing them", () => {
    const parsed = parseResumeText("Just a lonely sentence about nothing in particular.");
    expect(parsed.email).toBeNull();
    expect(parsed.phone).toBeNull();
    expect(parsed.linkedinUrl).toBeNull();
    expect(parsed.githubUrl).toBeNull();
    expect(parsed.skills).toEqual([]);
    expect(parsed.summary).toBeNull();
  });

  it("caps summary at 500 characters", () => {
    const long = "word ".repeat(200);
    const parsed = parseResumeText(`Summary\n${long}`);
    expect(parsed.summary).toBeTruthy();
    expect(parsed.summary!.length).toBeLessThanOrEqual(501);
  });
});
