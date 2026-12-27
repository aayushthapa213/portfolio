import type { Skill } from './types.ts';

/** One tool each, and only the projects whose `stack` (projects.ts) lists it: tests/unit/content.test.ts holds this. */
export const skills: Skill[] = [
  { name: 'TypeScript', evidence: 'Built with', projects: ['buildmypc', 'lamjung-drop', 'shopit-nepal', 'this-portfolio'], verified: true },
  { name: 'React', evidence: 'Built with', projects: ['buildmypc', 'lamjung-drop', 'shopit-nepal', 'face-attendance-prototype', 'this-portfolio'], verified: true },
  { name: 'Next.js', evidence: 'Built with', projects: ['lamjung-drop', 'shopit-nepal'], verified: true },
  { name: 'Tailwind CSS', evidence: 'Built with', projects: ['buildmypc', 'lamjung-drop', 'shopit-nepal', 'face-attendance-prototype'], verified: true },
  { name: 'Node.js', evidence: 'Built with', projects: ['ird-coupon-checker', 'face-attendance-prototype'], verified: true },
  { name: 'Express', evidence: 'Built with', projects: ['face-attendance-prototype'], verified: true },
  { name: 'NestJS', evidence: 'Built with', projects: ['shopit-nepal'], verified: true },
  { name: 'PostgreSQL', evidence: 'Built with', projects: ['lamjung-drop', 'shopit-nepal'], verified: true },
  { name: 'MongoDB', evidence: 'Built with', projects: ['face-attendance-prototype'], verified: true },
  { name: 'Cloudflare Workers', evidence: 'Built with', projects: ['buildmypc', 'lamjung-drop', 'ird-coupon-checker', 'this-portfolio'], verified: true },
  { name: 'Three.js', evidence: 'Built with', projects: ['buildmypc', 'this-portfolio'], verified: true },
  { name: 'React Three Fiber', evidence: 'Built with', projects: ['buildmypc'], verified: true },
  { name: 'Workers AI', evidence: 'Built with', projects: ['this-portfolio'], verified: true },
  { name: 'Tesseract.js', evidence: 'Built with', projects: ['ird-coupon-checker'], verified: true },
  { name: 'Python', evidence: 'Practised with', projects: ['face-attendance-prototype', 'ml-data-experiments'], verified: true },
  { name: 'Pandas', evidence: 'Practised with', projects: ['ml-data-experiments'], verified: true },
  { name: 'scikit-learn', evidence: 'Practised with', projects: ['ml-data-experiments'], verified: true },
  { name: 'TensorFlow / Keras', evidence: 'Practised with', projects: ['ml-data-experiments'], verified: true },
  { name: 'Statsmodels', evidence: 'Practised with', projects: ['ml-data-experiments'], verified: true },
  { name: 'face_recognition', evidence: 'Practised with', projects: ['face-attendance-prototype'], verified: true },
  { name: 'OpenCV', evidence: 'Practised with', projects: ['face-attendance-prototype'], verified: true },
  { name: 'Flask', evidence: 'Practised with', projects: ['face-attendance-prototype'], verified: true },
  { name: 'Streamlit', evidence: 'Practised with', projects: ['ml-data-experiments'], verified: true },
  { name: 'Zustand', evidence: 'Practised with', projects: ['shopit-nepal'], verified: true },
];
