import type { Library, Taxonomy } from '../src/model';

export const testTaxonomy: Taxonomy = {
  domains: {
    '1': { name: 'Life Sciences' },
    '2': { name: 'Social Sciences' },
    '3': { name: 'Physical Sciences' },
    '4': { name: 'Health Sciences' },
  },
  fields: {
    '13': { name: 'Biochemistry, Genetics and Molecular Biology', domainId: '1' },
    '17': { name: 'Computer Science', domainId: '3' },
    '26': { name: 'Mathematics', domainId: '3' },
    '27': { name: 'Medicine', domainId: '4' },
    '28': { name: 'Neuroscience', domainId: '1' },
    '32': { name: 'Psychology', domainId: '2' },
  },
  subfields: {
    '1312': { name: 'Molecular Biology', fieldId: '13' },
    '1702': { name: 'Artificial Intelligence', fieldId: '17' },
    '2604': { name: 'Applied Mathematics', fieldId: '26' },
    '2737': { name: 'Physiology (medical)', fieldId: '27' },
    '2802': { name: 'Behavioral Neuroscience', fieldId: '28' },
    '2805': { name: 'Cognitive Neuroscience', fieldId: '28' },
    '3203': { name: 'Clinical Psychology', fieldId: '32' },
    '3205': { name: 'Experimental and Cognitive Psychology', fieldId: '32' },
  },
  topics: {
    T10001: { name: 'Linear Algebra and Matrix Analysis', subfieldId: '2604' },
    T10002: { name: 'Programming Languages and Foundations', subfieldId: '1702' },
    T10003: { name: 'Cognitive Processes and Writing', subfieldId: '3205' },
    T10004: { name: 'Stress Responses and Cortisol', subfieldId: '2802' },
    T10005: { name: 'Neural and Behavioral Studies', subfieldId: '2805' },
    T10006: { name: 'Psychotherapy Techniques', subfieldId: '3203' },
    T10007: { name: 'Exercise Physiology', subfieldId: '2737' },
    T10008: { name: 'Molecular Biology and Genetics', subfieldId: '1312' },
  },
  keywords: {
    'linear-algebra': { name: 'linear algebra' },
    'programming': { name: 'programming' },
    'neuroscience': { name: 'neuroscience' },
    'psychotherapy': { name: 'psychotherapy' },
  },
};

export const testDisciplines: Library['disciplines'] = {
  '26': ['Algebra', 'Geometry', 'Calculus', 'Probability'],
  '17': ['Algorithms', 'Systems', 'Theory', 'Programming languages'],
  '32': ['Cognition', 'Development', 'Social psychology', 'Clinical psychology'],
  '28': ['Behavioral neuroscience', 'Cellular neuroscience', 'Cognitive neuroscience', 'Neuroendocrinology'],
  '27': ['Human physiology', 'Exercise physiology', 'Cardiology', 'Pathophysiology'],
};
