import { ApiRouteConfig, Handlers } from 'motia';
import { JobSearchSchema } from '../../src/services/job-search/types';
import { ai } from "../../src/services/ai";
import { z } from 'zod';
import { writeFileSync } from 'fs';
import { join } from 'path';

export const config: ApiRouteConfig = {
    type: 'api',
    name: 'JobSearchApiTrigger',
    description: 'Job Search API Trigger',
    flows: ['job-search'],
    method: 'POST',
    path: '/job-search',
    bodySchema: JobSearchSchema,
    responseSchema: {
        200: z.object({
            message: z.string(),
            recommended: z.array(z.any()),
            others: z.array(z.any()),
            totalJobs: z.number(),
            stats: z.object({
                totalFound: z.number(),
                recommended: z.number(),
                others: z.number(),
            }),
        }),
        500: z.object({ message: z.string() }),
    },
    emits: [],
};

const ADZUNA_APP_ID = process.env.ADZUNA_APP_ID;
const ADZUNA_APP_KEY = process.env.ADZUNA_APP_KEY;

function saveAdzunaResponse(response: any): void {
    const fileName = `adzuna-response-${Date.now()}.json`;
    const filePath = join(".", fileName);
    writeFileSync(filePath, JSON.stringify(response, null, 2));
    console.log(`Adzuna response saved to: ${filePath}`);
}

type StructuredJob = {
    id: string;
    title: string;
    company: string;
    location: string;
    city: string | null;
    state: string | null;
    country: string;
    latitude: number | null;
    longitude: number | null;
    type: string;
    contract_type: string | null;
    category_tag: string | null;
    category_label: string;
    salary_min: number | null;
    salary_max: number | null;
    salary_is_predicted: boolean;
    description: string;
    created: string;
    applyLink: string;
    remote: boolean;
    skills: string[];
};

type UserProfile = {
    skills: string[] | null;
    experience?: Array<{
        company: string | null;
        position: string | null;
        startDate: string | null;
        endDate: string | null;
        description: string | null;
        achievements: string[] | null;
    }>;
    projects?: Array<{
        title: string | null;
        description: string | null;
        technologiesUsed: string[] | null;
        highlights: string[] | null;
        link: string | null;
    }>;
    yearsOfExperience: number | null;
    summary: string | null;
};

type MatchedJob = StructuredJob & {
    matchScore: number;
    matchReasons: string[];
};

/**
 * Transforms raw Adzuna jobs to structured format with enhanced skills
 * Combines structuring and enhancement in single AI call
 */
async function transformAndEnhanceJobs(rawJobs: any[]): Promise<StructuredJob[]> {
    try {
        const prompt = buildTransformAndEnhancePrompt(rawJobs);

        const response = await ai.models.generateContent({
            model: 'gemini-2.0-flash-lite',
            contents: [{
                role: 'user',
                parts: [{ text: prompt }]
            }],
            config: {
                temperature: 0.2,
                responseMimeType: 'application/json'
            }
        });

        let textOutput: string | null = null;

        if (response.text) {
            textOutput = response.text;
        } else if (response.candidates?.[0]?.content?.parts) {
            textOutput = response.candidates[0].content.parts
                .map((p: any) => p.text || '')
                .join('');
        }

        if (!textOutput) {
            console.error('No text output generated from AI');
            return [];
        }

        let parsed: any;
        try {
            parsed = JSON.parse(textOutput);
        } catch (parseError) {
            console.error('Direct JSON parse failed:', parseError);
            console.error('AI response preview:', textOutput.substring(0, 500) + '...');

            // Try to extract JSON from markdown or other wrappers
            const jsonMatches = [
                textOutput.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/),
                textOutput.match(/(\{[\s\S]*\})/),
                textOutput.match(/(\[[\s\S]*\])/),
            ];

            for (const match of jsonMatches) {
                if (match && match[1]) {
                    try {
                        parsed = JSON.parse(match[1]);
                        console.log('Successfully parsed JSON from match');
                        break;
                    } catch (e2) {
                        console.error('Failed to parse extracted JSON:', e2);
                    }
                }
            }

            if (!parsed) {
                console.error('Failed to parse any valid JSON from AI response');
                return [];
            }
        }

        if (!parsed || !Array.isArray(parsed.jobs)) {
            console.error('Invalid response structure from AI');
            return [];
        }

        return parsed.jobs as StructuredJob[];

    } catch (error) {
        console.error('Error in transformAndEnhanceJobs:', error);
        return [];
    }
}

function buildTransformAndEnhancePrompt(rawJobs: any[]): string {
    const schema = {
        jobs: [
            {
                id: "string",
                title: "string",
                company: "string",
                location: "string",
                city: "string | null",
                state: "string | null",
                country: "string",
                latitude: "number | null",
                longitude: "number | null",
                type: "string",
                contract_type: "string | null",
                category_tag: "string | null",
                category_label: "string",
                salary_min: "number | null",
                salary_max: "number | null",
                salary_is_predicted: "boolean",
                description: "string - ENHANCED full description",
                created: "string",
                applyLink: "string",
                remote: "boolean",
                skills: ["array of strings - ENHANCED comprehensive skills"]
            }
        ]
    };

    const instruction = [
        'Transform raw Adzuna job data into structured format AND enhance each job.',
        '',
        'FIELD MAPPING (extract from input):',
        '- id: job.id',
        '- title: job.title',
        '- company: job.company.display_name (or "Unknown Company")',
        '- location: job.location.display_name (or "Remote")',
        '- city/state/country: from job.location.area [country, state, city] or null',
        '- latitude: job.latitude',
        '- longitude: job.longitude',
        '- type: job.contract_time (or "full_time")',
        '- contract_type: job.contract_type',
        '- category_tag: job.category.tag',
        '- category_label: job.category.label (or "General")',
        '- salary_min: job.salary_min',
        '- salary_max: job.salary_max',
        '- salary_is_predicted: convert "1"/1 to true, "0"/0 to false',
        '- created: job.created',
        '- applyLink: job.redirect_url',
        '- remote: true if title/description mentions "remote" or "work from home", else false',
        '',
        'ENHANCEMENT RULES:',
        '1. description field:',
        '   - If description ends with "..." (truncated), expand it intelligently to 150-250 words',
        '   - Based on job title, company, category, add realistic responsibilities and requirements',
        '   - Keep professional tone, do NOT invent company-specific details or salary',
        '   - If description is complete, keep it as-is',
        '',
        '2. skills field:',
        '   - Extract comprehensive technical skills from title and description',
        '   - Include: programming languages (javascript, python, java, typescript, etc.)',
        '   - Include: frameworks (react, angular, vue, node.js, express, django, spring boot, next.js, etc.)',
        '   - Include: databases (mongodb, postgresql, mysql, redis, etc.)',
        '   - Include: tools/platforms (docker, kubernetes, aws, azure, git, ci/cd, etc.)',
        '   - Include: methodologies (agile, scrum, devops, tdd, etc.)',
        '   - All skills must be lowercase',
        '   - Only include skills that are explicitly mentioned or strongly implied by the role',
        '   - Typical skill counts: 5-15 skills per job',
        '',
        'Output only valid JSON. Do not include any markdown, explanations, or extra text. The response must be parseable JSON starting with { and ending with }.'
    ].join('\n');

    return `SCHEMA:\n${JSON.stringify(schema, null, 2)}\n\nINSTRUCTIONS:\n${instruction}\n\nRAW_JOBS:\n${JSON.stringify(rawJobs, null, 2)}`;
}

/**
 * Matches jobs with user profile and returns scored results
 */
async function matchJobsWithProfile(
    jobs: StructuredJob[],
    userProfile: UserProfile
): Promise<{ recommended: MatchedJob[], others: MatchedJob[] }> {
    try {
        const prompt = buildMatchingPrompt(jobs, userProfile);

        const response = await ai.models.generateContent({
            model: 'gemini-1.5-flash',
            contents: [{
                role: 'user',
                parts: [{ text: prompt }]
            }],
            config: {
                temperature: 0.2,
                responseMimeType: 'application/json'
            }
        });

        let textOutput: string | null = null;

        if (response.text) {
            textOutput = response.text;
        } else if (response.candidates?.[0]?.content?.parts) {
            textOutput = response.candidates[0].content.parts
                .map((p: any) => p.text || '')
                .join('');
        }

        if (!textOutput) {
            console.error('No text output for job matching');
            return { recommended: [], others: [] };
        }

        let parsed: any;
        try {
            parsed = JSON.parse(textOutput);
        } catch (parseError) {
            console.error('Direct JSON parse failed in matching:', parseError);
            console.error('AI response preview:', textOutput.substring(0, 500) + '...');

            // Try to extract JSON from markdown or other wrappers
            const jsonMatches = [
                textOutput.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/),
                textOutput.match(/(\{[\s\S]*\})/),
                textOutput.match(/(\[[\s\S]*\])/),
            ];

            for (const match of jsonMatches) {
                if (match && match[1]) {
                    try {
                        parsed = JSON.parse(match[1]);
                        console.log('Successfully parsed JSON from match in matching');
                        break;
                    } catch (e2) {
                        console.error('Failed to parse extracted JSON in matching:', e2);
                    }
                }
            }

            if (!parsed) {
                console.error('Failed to parse any valid JSON from AI response in matching');
                return { recommended: [], others: [] };
            }
        }

        // Map scores back to jobs
        const scoresMap = new Map<string, { score: number; reasons: string[] }>(
            parsed.matches?.map((m: any) => [String(m.jobId), { score: m.score, reasons: m.reasons }]) || []
        );

        const matchedJobs: MatchedJob[] = jobs.map(job => {
            const matchData = scoresMap.get(String(job.id));
            return {
                ...job,
                matchScore: matchData?.score || 0,
                matchReasons: matchData?.reasons || []
            };
        });

        // Sort by score
        matchedJobs.sort((a, b) => b.matchScore - a.matchScore);

        // Split into recommended (70+) and others
        const recommended = matchedJobs.filter(job => job.matchScore >= 70);
        const others = matchedJobs.filter(job => job.matchScore < 70);

        return { recommended, others };

    } catch (error) {
        console.error('Error in matchJobsWithProfile:', error);
        return { recommended: [], others: [] };
    }
}

function buildMatchingPrompt(jobs: StructuredJob[], userProfile: UserProfile): string {
    const jobsData = jobs.map(job => ({
        id: job.id,
        title: job.title,
        company: job.company,
        location: job.location,
        type: job.type,
        description: job.description,
        skills: job.skills,
        category: job.category_label
    }));

    const userData = {
        skills: userProfile.skills || [],
        yearsOfExperience: userProfile.yearsOfExperience || 0,
        summary: userProfile.summary || '',
        recentRoles: userProfile.experience?.slice(0, 3).map(exp => ({
            position: exp.position,
            description: exp.description
        })) || [],
        projectTechnologies: userProfile.projects?.flatMap(proj =>
            proj.technologiesUsed || []
        ) || []
    };

    const schema = {
        matches: [
            {
                jobId: "string",
                score: "number (1-100)",
                reasons: ["array of 2-4 specific strings explaining the score"]
            }
        ]
    };

    const instruction = [
        'Match a candidate profile with job postings. Calculate match score (1-100) for EACH job.',
        '',
        'SCORING CRITERIA (total 100 points):',
        '',
        '1. Skills Match (40 points):',
        '   - Exact skill matches: 3-4 points each',
        '   - Related/similar technologies: 1-2 points each',
        '   - Missing critical job skills: -5 points each',
        '   - Example: Job needs [react, node.js, mongodb], user has [react, vue, postgresql]',
        '     → +4 (react exact), +1 (vue similar to react), +1 (postgresql similar to mongodb), -3 (missing node.js) = 3/10 skills points',
        '',
        '2. Experience Level (25 points):',
        '   - Match user years to role level:',
        '     * Junior/Entry roles: 0-2 years = full points, 3-5 years = -5, 6+ years = -10',
        '     * Mid-level/Developer roles: 2-5 years = full points, 0-1 years = -10, 6-8 years = -5, 9+ = -10',
        '     * Senior/Lead roles: 5+ years = full points, 3-4 years = -10, 0-2 years = -20',
        '',
        '3. Role Relevance (20 points):',
        '   - Job title/description matches user\'s recent roles and summary',
        '   - Previous similar positions: +15-20 points',
        '   - Related but different roles: +8-14 points',
        '   - Unrelated roles: +0-7 points',
        '',
        '4. Project/Tech Stack (15 points):',
        '   - Technologies in user\'s projects match job requirements',
        '   - Strong overlap: +12-15 points',
        '   - Moderate overlap: +6-11 points',
        '   - Weak overlap: +0-5 points',
        '',
        'SCORING RANGES:',
        '- 90-100: Excellent match, highly qualified (strong skills + experience + relevant background)',
        '- 70-89: Good match, recommended (most skills + good experience fit)',
        '- 50-69: Moderate match, some gaps (partial skills or experience mismatch)',
        '- 30-49: Weak match, significant gaps (few matching skills or wrong experience level)',
        '- 1-29: Poor match, not suitable (minimal overlap)',
        '',
        'REASONS (provide 2-4 bullet points):',
        '- List specific matching skills: "Strong match: React, Node.js, MongoDB"',
        '- Note experience fit: "3 years experience aligns with mid-level role"',
        '- Highlight gaps: "Missing: Docker, Kubernetes"',
        '- Mention role relevance: "Previous Full Stack Developer experience relevant"',
        '',
        'CRITICAL: Score ALL jobs in the input. Return JSON only. Output only valid JSON. Do not include any markdown, explanations, or extra text. The response must be parseable JSON starting with { and ending with }.'
    ].join('\n');

    return `SCHEMA:\n${JSON.stringify(schema, null, 2)}\n\nINSTRUCTIONS:\n${instruction}\n\nUSER_PROFILE:\n${JSON.stringify(userData, null, 2)}\n\nJOBS:\n${JSON.stringify(jobsData, null, 2)}`;
}

async function searchJobsWithAdzuna(searchParams: {
    what_and: string;
    results_per_page?: number;
    salary_min?: number;
    max_days_old?: number;
    type: string[];
}): Promise<any[]> {
    if (!ADZUNA_APP_ID || !ADZUNA_APP_KEY) {
        throw new Error('ADZUNA_APP_ID and ADZUNA_APP_KEY environment variables are required');
    }

    const params = new URLSearchParams({
        app_id: ADZUNA_APP_ID,
        app_key: ADZUNA_APP_KEY,
        results_per_page: String(searchParams.results_per_page || 10),
        what_and: searchParams.what_and,
        max_days_old: String(searchParams.max_days_old || 7),
        location0: "India",
    });

    if (searchParams.salary_min !== undefined) {
        params.append('salary_min', String(searchParams.salary_min));
    }

    if (searchParams.type) {
        if (searchParams.type.includes("full-time")) {
            params.append('full_time', '1');
        }
        if (searchParams.type.includes("part-time")) {
            params.append('part_time', '1');
        }
        if (searchParams.type.includes("contract")) {
            params.append('contract', '1');
        }
    }

    const apiUrl = `http://api.adzuna.com/v1/api/jobs/in/search/1?${params.toString()}`;

    console.log('Searching jobs with Adzuna API...');
    console.log(`API URL: ${apiUrl.replace(ADZUNA_APP_KEY, '***')}`);

    try {
        const response = await fetch(apiUrl);

        if (!response.ok) {
            throw new Error(`Adzuna API request failed: ${response.status} - ${await response.text()}`);
        }

        const data = await response.json();

        if (!data.results) {
            console.warn('No results found in Adzuna response');
            return [];
        }

        console.log(`Adzuna search completed! Found ${data.results.length} jobs`);
        return data.results;

    } catch (error) {
        console.error('Error calling Adzuna API:', error);
        throw error;
    }
}

export const handler: Handlers['JobSearchApiTrigger'] = async (req, { logger }) => {
    logger.info('Step-01: Starting job search with Adzuna API');

    try {
        const { roles, type, skills, experience, projects, yearsOfExperience, summary, ...rest } = req.body;

        // Create properly typed user profile
        const userProfile: UserProfile = {
            skills: skills as UserProfile['skills'],
            experience: experience as UserProfile['experience'],
            projects: projects as UserProfile['projects'],
            yearsOfExperience: yearsOfExperience as UserProfile['yearsOfExperience'],
            summary: summary as UserProfile['summary']
        };


        const jobQuery = roles.join(' ');

        const searchParams = {
            what_and: jobQuery,
            results_per_page: 15,
            type: type,
        };

        // Step 1: Search jobs from Adzuna
        const rawJobs = await searchJobsWithAdzuna(searchParams);
        saveAdzunaResponse(rawJobs);
        logger.info(`Step-02: Found ${rawJobs.length} jobs from Adzuna`);

        if (rawJobs.length === 0) {
            return {
                status: 200,
                body: {
                    message: 'No jobs found',
                    recommended: [],
                    others: [],
                    totalJobs: 0,
                    stats: {
                        totalFound: 0,
                        recommended: 0,
                        others: 0
                    }
                }
            };
        }

        // Step 2: Transform and enhance jobs in single AI call
        const structuredJobs = await transformAndEnhanceJobs(rawJobs);
        saveAdzunaResponse(structuredJobs);
        logger.info(`Step-03: Transformed and enhanced ${structuredJobs.length} jobs`);

        if (structuredJobs.length === 0) {
            logger.error('Failed to transform jobs');
            return {
                status: 500,
                body: { message: 'Failed to process job data' }
            };
        }

        // Step 3: Match jobs with user profile
        const { recommended, others } = await matchJobsWithProfile(structuredJobs, userProfile);
        logger.info(`Step-04: Matched jobs - ${recommended.length} recommended, ${others.length} others`);

        // Step 4: Format final response
        const formatJob = (job: MatchedJob) => ({
            id: job.id,
            title: job.title,
            company: job.company,
            location: job.location,
            city: job.city,
            state: job.state,
            country: job.country,
            type: job.type.replace('_', ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
            category: job.category_label,
            salary: job.salary_min && job.salary_max
                ? `₹${job.salary_min} - ₹${job.salary_max}`
                : job.salary_min
                    ? `From ₹${job.salary_min}`
                    : job.salary_max
                        ? `Up to ₹${job.salary_max}`
                        : 'Not specified',
            description: job.description,
            postedDate: job.created,
            applyLink: job.applyLink,
            remote: job.remote,
            skills: job.skills,
            matchScore: job.matchScore,
            matchReasons: job.matchReasons
        });

        const formattedRecommended = recommended.map(formatJob);
        const formattedOthers = others.map(formatJob);

        logger.info('Step-05: Job search completed successfully');

        const jobs = {
            message: 'Job search completed successfully',
            recommended: formattedRecommended,
            others: formattedOthers,
            totalJobs: formattedRecommended.length + formattedOthers.length,
            stats: {
                totalFound: rawJobs.length,
                recommended: formattedRecommended.length,
                others: formattedOthers.length
            }
        }

        return {
            status: 200,
            body: jobs

        };
    } catch (err) {
        const error = err as Error
        logger.error('Job search failed', { err: error.message });
        return { status: 500, body: { message: `Job search failed: ${error.message}` } };
    }
};