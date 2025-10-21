import { ApiRouteConfig, Handlers } from 'motia';
import { z } from 'zod';
import { PDFParse } from 'pdf-parse';
import { ResumeSchema } from '../../src/services/resume/types';
import { calculateExperienceYears } from '../../src/services/resume/utils';
import { extractResumeWithGemini } from '../../src/services/resume/service';


export const config: ApiRouteConfig = {
    type: 'api',
    name: 'ExtractResume',
    description: 'Extract Resume details',
    flows: ['resume'],
    method: 'POST',
    path: '/resume',
    bodySchema: z.object({
        fileName: z.string(),
        mimeType: z.string(),
        data: z.string(),
    }),
    responseSchema: {
        200: z.object({
            message: z.string(),
            result: ResumeSchema,
        }),
        400: z.object({ message: z.string() }),
        500: z.object({ message: z.string() }),
    },
    emits: [],
};

export const handler: Handlers['ExtractResume'] = async (req, { logger, traceId }) => {
    logger.info('Processing Resume Extraction', { headers: (req as any)?.headers });

    try {
        const { data: fileData, mimeType } = req.body

        if (!mimeType.includes('pdf')) {
            return {
                status: 400,
                body: { message: 'Only PDF files are supported' }
            }
        }

        logger.info('Converting base64 to buffer')
        const fileBuffer = Buffer.from(fileData, 'base64')

        if (fileBuffer.length === 0) {
            return {
                status: 400,
                body: { message: 'Empty file received' }
            }
        }

        logger.info('Buffer created', { size: fileBuffer.length })

        const uint8Array = new Uint8Array(fileBuffer)

        logger.info('Extracting text from PDF')

        const parser = new PDFParse(uint8Array)
        const pdfData = await parser.getText();
        const text = pdfData.text.trim();

        if (!text) {
            return { status: 400, body: { message: 'Unable to extract text from PDF' } };
        }

        logger.info('Text extracted from PDF', text.slice(0, 20))

        const result: z.infer<typeof ResumeSchema> = await extractResumeWithGemini(text);
        // const result: z.infer<typeof ResumeSchema> = {
        //     name: 'Sid',
        //     email: null,
        //     phone: null,
        //     address: null,
        //     linkedin: null,
        //     github: null,
        //     portfolio: null,
        //     summary: 'Aspiring Computer Engineer with a strong foundation in software development, machine learning and AI technologies. Skilled in designing and deploying robust applications. Passionate about leveraging machine learning and software engineering principles to build innovative solutions. I aim to apply my technical expertise to create innovative solutions that solve real-world problems. Seeking to contribute to cutting-edge projects, contribute to dynamic teams and grow as a professional in a challenging role.',
        //     skills: [
        //         'Python', 'Golang',
        //         'JavaScript', 'TypeScript',
        //         'PHP', 'C',
        //         'C++', 'Scikit-learn',
        //         'TensorFlow', 'Pandas',
        //         'NumPy', 'Ollama',
        //         'Langchain', 'FastAPI',
        //         'Flask', 'Nextjs',
        //         'Laravel', 'Docker',
        //         'Jenkins', 'Git',
        //         'Kubernetes', 'SQL',
        //         'REST APIs', 'Version Control (Git)',
        //         'Data Visualization'
        //     ],
        //     experience: [
        //         {
        //             company: 'Compozent',
        //             position: 'Junior AI Intern',
        //             startDate: 'Dec 2024',
        //             endDate: 'Jan 2025',
        //             description: null,
        //         }
        //     ],
        //     projects: [
        //         {
        //             title: 'Smart AI Learning Assistant',
        //             description: 'An intelligent platform designed to assist users in learning by providing personalized suggestions and managing resources.',
        //             link: null
        //         },
        //         {
        //             title: 'Smart Inventory Management System using Demand Forecasting',
        //             description: 'A system that predicts future product demand and recommends optimal inventory levels using machine learning.',
        //             link: null
        //         }
        //     ],
        //     education: [
        //         {
        //             school: 'Street City College',
        //             degree: 'Bachelor of Engineering in Computer Engineering',
        //             startDate: 'Oct 2022',
        //             endDate: 'pursuing',
        //             cgpaOrPercentage: '8.69'
        //         },
        //         {
        //             school: 'Street city high school',
        //             degree: '12th - HSC Board',
        //             startDate: null,
        //             endDate: '2022',
        //             cgpaOrPercentage: '83.67%'
        //         },
        //         {
        //             school: 'Street city academy',
        //             degree: '10th - SSC Board',
        //             startDate: null,
        //             endDate: '2020',
        //             cgpaOrPercentage: '94%'
        //         }
        //     ],
        //     certifications: ['Full Stack Web Development Course Issued by 100xdevs, 2024'],
        //     achievements: [],
        //     languages: []
        // }

        const yearsOfExperience = calculateExperienceYears(result.experience);
        result.yearsOfExperience = yearsOfExperience;

        logger.info("Years of experience", { yearsOfExperience });

        return { status: 200, body: { message: 'Resume extracted successfully', result } };
    } catch (err: any) {
        logger.error?.('Resume extraction failed', { err: err?.message || err, traceId });
        return { status: 500, body: { message: 'Failed to extract resume details' } };
    }
};

