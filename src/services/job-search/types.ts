import { z } from "zod";
import { normalizeString } from "./utils";

export const JobSearchSchema = z.object({
    name: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    address: z.string().nullable(),
    linkedin: z.string().nullable(),
    github: z.string().nullable(),
    portfolio: z.string().nullable(),
    summary: z.string().nullable(),
    skills: z.array(z.string()).nullable(),
    experience: z.array(
        z.object({
            company: z.string().nullable(),
            position: z.string().nullable(),
            startDate: z.string().nullable(),
            endDate: z.string().nullable(),
            description: z.string().nullable(),
            achievements: z.array(z.string()).nullable(),
        })
    ).optional(),
    projects: z.array(
        z.object({
            title: z.string().nullable(),
            description: z.string().nullable(),
            technologiesUsed: z.array(z.string()).nullable(),
            highlights: z.array(z.string()).nullable(),
            link: z.string().nullable(),
        })
    ).optional(),
    education: z.array(
        z.object({
            school: z.string().nullable(),
            degree: z.string().nullable(),
            startDate: z.string().nullable(),
            endDate: z.string().nullable(),
            cgpaOrPercentage: z.string().nullable(),
        })
    ).optional(),
    certifications: z.array(z.string()).nullable(),
    achievements: z.array(z.string()).nullable(),
    languages: z.array(z.string()).nullable(),
    yearsOfExperience: z.number().nullable(),
    primaryResumeId: z.string().nullable(),

    // Prefernces
    roles: z
        .array(z.string().min(1, "Role cannot be empty"))
        .min(1, "Add at least one job role")
        .max(10, "You can add up to 10 roles")
        .transform((arr) => {
            const filtered = arr.filter((role) => role.trim().length > 0);
            const lowerCaseMap = new Map<string, string>();
            filtered.forEach((role) => {
                const trimmed = role.trim();
                const key = normalizeString(trimmed);
                if (!lowerCaseMap.has(key)) {
                    lowerCaseMap.set(key, trimmed);
                }
            });

            return Array.from(lowerCaseMap.values());
        }),
    type: z
        .array(z.enum(["full-time", "part-time", "contract", "internship"]))
        .min(1, "Select at least one type")
        .transform((arr) => Array.from(new Set(arr))),
    mode: z
        .array(z.enum(["on-site", "remote", "hybrid"]))
        .min(1, "Select at least one mode")
        .transform((arr) => Array.from(new Set(arr))),
    location: z.array(z.string()).max(5, "You can add up to five locations"),
})