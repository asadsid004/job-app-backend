import { ApiRouteConfig, Handlers } from 'motia';
import { JobSearchSchema } from './types';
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
            jobs: z.array(z.any()),
            totalJobs: z.number(),
        }),
        500: z.object({ message: z.string() }),
    },
    emits: [],
};

// Bright Data API configuration
const BRIGHTDATA_API_KEY = process.env.BRIGHTDATA_API_KEY;
const LINKEDIN_JOBS_DATASET_ID = 'gd_lpfll7v5hcqtkxl6l'; // LinkedIn job listings dataset

interface JobSearchParams {
    location: string;          // required: The specific location where the jobs are located
    keyword: string;          // required: A keyword or job title for searching jobs
    country?: string;         // optional: The country code in 2-letter format (e.g., US, FR)
    time_range?: string;      // optional: The time range of the job postings (e.g., past_week, past_month)
    job_type?: string;        // optional: The type of job (e.g., "full-time", "part-time")
    experience_level?: string; // optional: The required experience level (e.g., "entry-level", "mid-senior")
    remote?: string;          // optional: Whether the job is remote (e.g., "yes" or "no")
    company?: string;         // optional: The company name to filter jobs by
    selective_search?: boolean; // optional: When true, excludes job titles that do not contain keywords
    limit?: number;           // optional: Number of jobs to return (not part of Bright Data API)
}

// Function to save Bright Data response to JSON file
function saveBrightDataResponse(response: any): void {
    const fileName = `brightdata-response-${Date.now()}.json`;
    const filePath = join(".", fileName);
    writeFileSync(filePath, JSON.stringify(response, null, 2));
    console.log(`Bright Data response saved to: ${filePath}`);
}

async function searchLinkedInJobsWithMultipleEntries(searchEntries: any[]): Promise<any[]> {
    if (!BRIGHTDATA_API_KEY) {
        throw new Error('BRIGHTDATA_API_KEY environment variable is required');
    }

    // Use the data array directly as provided
    const data = JSON.stringify(searchEntries);

    console.log('Triggering Bright Data LinkedIn job search with multiple entries...');
    console.log(`Number of search combinations: ${searchEntries.length}`);

    // Use the fetch pattern from the docs example
    const response = await fetch(
        `https://api.brightdata.com/datasets/v3/trigger?dataset_id=${LINKEDIN_JOBS_DATASET_ID}&include_errors=true&type=discover_new&discover_by=keyword&limit_per_input=10`,
        {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${BRIGHTDATA_API_KEY}`,
                "Content-Type": "application/json",
            },
            body: data,
        }
    );

    if (!response.ok) {
        throw new Error(`Bright Data trigger failed: ${response.status} - ${await response.text()}`);
    }

    const triggerResult = await response.json();
    const snapshotId = triggerResult.snapshot_id;

    if (!snapshotId) {
        throw new Error('No snapshot_id returned from Bright Data');
    }

    console.log(`Job search triggered! Snapshot ID: ${snapshotId}`);

    // Poll for results
    const snapshotUrl = `https://api.brightdata.com/datasets/v3/snapshot/${snapshotId}?format=json`;
    const maxRetries = 30; // 5 minutes max (30 * 10 seconds)
    let retries = 0;

    while (retries < maxRetries) {
        console.log(`Polling snapshot... (attempt ${retries + 1}/${maxRetries})`);

        const snapshotResponse = await fetch(snapshotUrl, {
            headers: {
                "Authorization": `Bearer ${BRIGHTDATA_API_KEY}`,
            },
        });

        if (snapshotResponse.status === 200) {
            const data = await snapshotResponse.json();
            console.log(`Job search completed! Found ${data.length} jobs`);
            return data;
        } else if (snapshotResponse.status === 202) {
            // Still processing, wait and retry
            console.log('Snapshot not ready yet, waiting 10 seconds...');
            await new Promise(resolve => setTimeout(resolve, 10000));
            retries++;
        } else {
            throw new Error(`Snapshot polling failed: ${snapshotResponse.status} - ${await snapshotResponse.text()}`);
        }
    }

    throw new Error('Timeout waiting for Bright Data results');
}

export const handler: Handlers['JobSearchApiTrigger'] = async (req, { logger }) => {
    logger.info('Step-01: Starting LinkedIn job search');
    logger.info("REQUEST DATA:", { data: req.body });

    try {
        const { roles, type, mode, location } = req.body;

        // Create all combinations of search parameters
        const searchEntries = [];

        for (const role of roles) {
            for (const jobType of type) {
                // Create entry for remote jobs if "remote" is in mode
                if (mode.includes('remote')) {
                    searchEntries.push({
                        location: location[0] || 'India',
                        keyword: role,
                        country: 'IN',
                        time_range: 'Past month',
                        job_type: "Full-time",
                        experience_level: 'Entry level',
                        remote: 'On-site', // This might be confusing - let's clarify
                        selective_search: true,
                        company: '',
                        location_radius: '',
                    });
                }

                // Create entry for on-site jobs if "on-site" is in mode
                if (mode.includes('on-site')) {
                    searchEntries.push({
                        location: location[0] || 'India',
                        keyword: role,
                        country: 'IN',
                        time_range: 'Past month',
                        job_type: "Full-time",
                        experience_level: 'Entry level',
                        remote: 'On-site',
                        selective_search: true,
                        company: '',
                        location_radius: '',
                    });
                }

                // Create entry for hybrid jobs if "hybrid" is in mode
                if (mode.includes('hybrid')) {
                    searchEntries.push({
                        location: location[0] || 'India',
                        keyword: role,
                        country: 'IN',
                        time_range: 'Past month',
                        job_type: "Full-time",
                        experience_level: 'Entry level',
                        remote: 'Hybrid',
                        selective_search: true,
                        company: '',
                        location_radius: '',
                    });
                }
            }
        }

        // If no specific mode preferences, default to remote-friendly search
        if (searchEntries.length === 0) {
            for (const role of roles) {
                for (const jobType of type) {
                    searchEntries.push({
                        location: location[0] || 'India',
                        keyword: role,
                        country: 'IN',
                        time_range: 'Past month',
                        job_type: jobType,
                        experience_level: 'Entry level',
                        remote: 'On-site',
                        selective_search: true,
                        company: '',
                        location_radius: '',
                    });
                }
            }
        }

        logger.info(`Created ${searchEntries.length} search combinations`);

        // Call Bright Data API with all search combinations
        const jobs = await searchLinkedInJobsWithMultipleEntries(searchEntries);

        // Save the Bright Data response to JSON file
        saveBrightDataResponse(jobs);

        // Transform Bright Data response to our format
        const formattedJobs = jobs.map((job: any) => ({
            id: job.job_posting_id || `job_${Math.random()}`,
            title: job.job_title || 'Unknown Title',
            company: job.company_name || 'Unknown Company',
            location: job.job_location || 'Remote',
            type: job.job_employment_type || 'Full-time',
            salary: job.base_salary || job.job_base_pay_range || 'Not specified',
            skills: [], // Bright Data doesn't provide skills in basic response
            description: job.job_summary || job.job_description_formatted || '',
            postedDate: job.job_posted_date || '',
            applyLink: job.apply_link || '',
            companyUrl: job.company_url || '',
        }));

        logger.info(`Job search completed successfully. Found ${formattedJobs.length} jobs`);

        return {
            status: 200,
            body: {
                message: 'Job search completed successfully',
                jobs: formattedJobs,
                totalJobs: formattedJobs.length,
            }
        };
    } catch (err: any) {
        logger.error('Job search failed', { err: err.message });
        return { status: 500, body: { message: `Job search failed: ${err.message}` } };
    }
};

