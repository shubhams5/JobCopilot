import {
  mapNaukriRecommendedJob,
  parseNaukriRecommendedJobsPayload,
} from './naukri-recommended.parser';

describe('naukri-recommended.parser', () => {
  it('parses jrecom jobDetails into rich apply listings', () => {
    const payload = {
      noOfJobs: 2,
      jobDetails: [
        {
          title: 'React JS Developer',
          jobId: '310726011569',
          companyName: 'Tata Consultancy Services',
          tagsAndSkills:
            'CSS,Frontend Development,Javascript,HTML,React.js,TypeScript,Redux,Bootstrap',
          placeholders: [
            { type: 'experience', label: '6-11 Yrs' },
            { type: 'salary', label: 'Not disclosed' },
            { type: 'location', label: 'Pune, Hyderabad, Bengaluru' },
          ],
          jdURL:
            '/job-listings-react-js-developer-tata-consultancy-services-hyderabad-pune-bengaluru-6-to-11-years-310726011569',
          jobDescription:
            'must have previous professional experience working with ReactJS<br><br>must have experience writing regular unit tests',
          showMultipleApply: true,
          companyApplyJob: false,
          experienceText: 'Mid level',
        },
        {
          title: 'Senior Backend Engineer',
          jobId: '310726026880',
          companyName: 'Mywhy',
          tagsAndSkills:
            'Kafka,Distributed Systems,Microservices,AWS,Python,Java,PostgreSQL,Go',
          placeholders: [
            { type: 'experience', label: '5-10 Yrs' },
            { type: 'salary', label: '40-45 Lacs PA' },
            { type: 'location', label: 'Remote' },
          ],
          jdURL:
            '/job-listings-senior-backend-engineer-mywhy-bengaluru-5-to-10-years-310726026880',
          jobDescription:
            'Experience with distributed systems and microservices<br><br>5+ Backend development experience',
          showMultipleApply: true,
          companyApplyJob: false,
        },
      ],
    };

    const listings = parseNaukriRecommendedJobsPayload(payload);
    expect(listings).toHaveLength(2);

    expect(listings[0]).toMatchObject({
      title: 'React JS Developer',
      company: 'Tata Consultancy Services',
      location: 'Pune, Hyderabad, Bengaluru',
      externalId: '310726011569',
      easyApply: true,
    });
    expect(listings[0].url).toContain('310726011569');
    expect(listings[0].description).toContain('ReactJS');
    expect(listings[0].description).toContain('Key skills: CSS,Frontend Development');
    expect(listings[0].description).not.toContain('<br>');

    expect(listings[1]).toMatchObject({
      title: 'Senior Backend Engineer',
      company: 'Mywhy',
      location: 'Remote',
    });
    expect(listings[1].description).toContain('PostgreSQL');
    expect(listings[1].description).toContain('Backend development');
  });

  it('builds url from jobId when jdURL is missing', () => {
    const listing = mapNaukriRecommendedJob({
      title: 'Backend Engineer',
      companyName: 'Acme',
      jobId: '12345',
      tagsAndSkills: 'Node.js,TypeScript',
    });

    expect(listing?.url).toBe('https://www.naukri.com/job-listings-12345');
    expect(listing?.description).toContain('Node.js');
  });

  it('returns empty for non-jrecom payloads', () => {
    expect(parseNaukriRecommendedJobsPayload({ jobs: [] })).toEqual([]);
    expect(parseNaukriRecommendedJobsPayload(null)).toEqual([]);
  });
});
