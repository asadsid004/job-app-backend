# Adzuna Job Search API Integration

This job search API now integrates with Adzuna's Job Search API to fetch real job listings.

## Setup

1. **Get Adzuna API Credentials**:
   - Sign up at [Adzuna](https://developer.adzuna.com/)
   - Get your `app_id` and `app_key` from the dashboard

2. **Set Environment Variables**:
   ```bash
   export ADZUNA_APP_ID=your_app_id_here
   export ADZUNA_APP_KEY=your_app_key_here
   ```

3. **Start the Motia server**:
   ```bash
   npm run dev
   ```

## API Usage

The job search API accepts the same request format and returns real job data from Adzuna:

```bash
curl -X POST http://localhost:3000/job-search \
  -H "Content-Type: application/json" \
  -d '{
    "name": "John Doe",
    "email": "john@example.com",
    "roles": ["Software Engineer", "Full Stack Developer"],
    "type": ["full-time"],
    "mode": ["remote", "hybrid"],
    "location": ["Mumbai", "Delhi"]
  }'
```

## Response Format

```json
{
  "message": "Job search completed successfully",
  "jobs": [
    {
      "id": "adzuna_job_id",
      "title": "Senior Software Engineer",
      "company": "Tech Corp",
      "location": "Mumbai, Maharashtra",
      "type": "full_time",
      "salary": "50000 - 80000",
      "description": "Job description snippet...",
      "postedDate": "2024-01-15T10:30:00Z",
      "applyLink": "https://adzuna.co.uk/jobs/land/ad/123456789",
      "companyUrl": ""
    }
  ],
  "totalJobs": 20
}
```

## How It Works

1. **Query Building**: Converts your search preferences into Adzuna API parameters
2. **API Call**: Makes a GET request to `http://api.adzuna.com/v1/api/jobs/in/search/1`
3. **Response Parsing**: Transforms Adzuna's response format to your expected schema
4. **File Storage**: Saves raw API responses to JSON files for debugging

## Adzuna API Parameters Used

- **`what`**: Job title/keywords (from your `roles`)
- **`where`**: Location (from your `location`)  
- **`results_per_page`**: Number of jobs to return (default: 20)
- **`full_time`**: 1 for full-time jobs
- **`permanent`**: 1 for permanent positions
- **`content_type`**: application/json

## File Storage

Raw Adzuna API responses are saved to timestamped JSON files:
```
steps/job-search/
└── adzuna-response-1734567890123.json
```

Each file contains the complete Adzuna API response for debugging and analysis.

## Country Support

Currently configured for India (`/in/`), but can be easily changed to other countries:
- UK: `/gb/`
- US: `/us/` 
- Canada: `/ca/`
- Australia: `/au/`

## Rate Limits

Adzuna has rate limits depending on your plan. Free tier allows limited requests per day.

## Limitations

- Requires Adzuna API credentials
- Job search may take some time to complete
- Limited to 20 jobs per search for faster response times
- Skills matching is not included (would require additional AI processing)
