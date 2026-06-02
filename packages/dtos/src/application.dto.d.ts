export declare enum ApplicationStatus {
    APPLIED = "Applied",
    HR = "HR",
    INTERVIEW = "Interview",
    OFFER = "Offer",
    REJECTED = "Rejected"
}
export declare class ApplicationDto {
    id: string;
    company: string;
    role: string;
    status: ApplicationStatus;
    jobLink?: string;
    salaryMin?: number;
    salaryMax?: number;
    recruiter?: string;
    notes?: string;
}
