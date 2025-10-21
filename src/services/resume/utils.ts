export function cleanResumeOutput(data: any) {
    const cleanText = (value: any) => {
        if (typeof value === "string") {
            return value.replace(/\s*\n\s*/g, " ").replace(/\s{2,}/g, " ").trim();
        }
        return value;
    };

    const recursiveClean = (obj: any): any => {
        if (Array.isArray(obj)) return obj.map(recursiveClean);
        if (typeof obj === "object" && obj !== null) {
            const cleaned: any = {};
            for (const [key, val] of Object.entries(obj)) {
                cleaned[key] = recursiveClean(val);
            }
            return cleaned;
        }
        return cleanText(obj);
    };

    return recursiveClean(data);
}


export function calculateExperienceYears(experience: any[] | undefined): number | null {
    if (!experience || experience.length === 0) return null;

    const parseDate = (str?: string | null) => {
        if (!str) return null;
        const clean = str.toLowerCase().trim();
        if (clean.includes('present') || clean.includes('current')) return new Date();
        const date = new Date(clean);
        return isNaN(date.getTime()) ? null : date;
    };

    let totalMonths = 0;
    for (const exp of experience) {
        const start = parseDate(exp.startDate);
        const end = parseDate(exp.endDate) || new Date();
        if (start && end && end > start) {
            const months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
            totalMonths += months;
        }
    }

    const years = +(totalMonths / 12).toFixed(1);
    return years > 0 ? years : null;
}