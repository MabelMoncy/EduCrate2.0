import React, { useMemo } from 'react';
import { Check } from 'lucide-react';
import Layout from '../components/Layout';
import usePageMeta from '../hooks/usePageMeta';

const FAQS = [
  {
    question: 'What is EduCrate 2.0?',
    answer:
      'EduCrate 2.0 is a free, centralized academic repository built for APJ Abdul Kalam Technological University (KTU) B.Tech 2024 Scheme students. It organizes lecture notes, previous year question papers (PYQs), assignments, and study materials by semester (S1 through S8) and subject.',
  },
  {
    question: 'Which KTU syllabus and semesters does EduCrate cover?',
    answer:
      'EduCrate covers the KTU B.Tech 2024 Scheme across all semesters S1 through S8, including official semester-wise syllabus PDFs, subject-wise notes, and PYQ folders unlocked for student browsing and contributions.',
  },
  {
    question: 'How are uploaded notes and PYQs verified on EduCrate?',
    answer:
      'Student-submitted PYQs and study materials go through a moderation review before appearing in public semester and PYQ listings, ensuring accurate semester, subject, and year tagging under the KTU 2024 Scheme.',
  },
  {
    question: 'Do I need an account to browse notes and PYQs?',
    answer:
      'You can browse semesters, search subjects, and view public notes and PYQs without creating an account. Signing in with Google lets you bookmark resources to your personal Library and upload study materials.',
  },
];

export default function About() {
  const aboutSchema = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://educrate.live/' },
            { '@type': 'ListItem', position: 2, name: 'About', item: 'https://educrate.live/about' },
          ],
        },
        {
          '@type': 'FAQPage',
          mainEntity: FAQS.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: item.answer,
            },
          })),
        },
      ],
    }),
    []
  );

  usePageMeta({
    title: 'About EduCrate — KTU B.Tech 2024 Scheme Notes & PYQs FAQ',
    description:
      'Learn how EduCrate 2.0 organizes KTU B.Tech 2024 Scheme lecture notes, previous year question papers (PYQs), and study resources across Semesters S1–S8.',
    path: '/about',
    schema: aboutSchema,
  });

  return (
    <Layout>
      <article className="max-w-4xl mx-auto space-y-10 text-textSecondary leading-relaxed">
        <header className="mb-8 text-center md:text-left mt-4 md:mt-0">
          <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-2">About EduCrate 2.0</h1>
          <p className="text-textMuted max-w-2xl mx-auto md:mx-0">
            A centralized digital repository for KTU B.Tech 2024 Scheme notes, PYQs, and study materials.
          </p>
        </header>

        <section aria-labelledby="what-is-educrate" className="bg-surface border border-border shadow-card p-6 md:p-8 rounded-xl space-y-4">
          <h2 id="what-is-educrate" className="text-xl md:text-2xl font-bold text-foreground">
            What is EduCrate and who is it for?
          </h2>
          <p>
            EduCrate is a centralized note-sharing and study repository built exclusively for APJ Abdul Kalam Technological University (KTU) B.Tech students following the 2024 Scheme. It brings together lecture notes, previous year question papers (PYQs), assignments, and syllabus-aligned study materials in one place.
          </p>
          <p>
            Resources are organized semester-wise (S1–S8) and subject-wise so students do not have to hunt through scattered messaging groups or broken links before exams.
          </p>
        </section>

        <section aria-labelledby="key-features">
          <h2 id="key-features" className="text-2xl font-bold text-foreground mb-4 text-center md:text-left">
            What does EduCrate include?
          </h2>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              'Exclusive coverage of the KTU B.Tech 2024 Scheme syllabus',
              'Lecture notes, previous year question papers (PYQs), and study guides',
              'Structured semester-wise (S1–S8) and subject-wise organization',
              'Fast search across subjects, exam years, and resource titles',
              'Moderated student uploads for reliable community sharing',
              'Personal Library bookmarks and in-browser PDF preview',
            ].map((feature, index) => (
              <li key={index} className="flex items-start gap-3 bg-surface border border-border shadow-card p-4 rounded-lg">
                <div className="w-6 h-6 rounded-full bg-primary/12 text-primaryText flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Check size={14} />
                </div>
                <span className="text-foreground">{feature}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="faq-heading" className="space-y-4">
          <h2 id="faq-heading" className="text-2xl font-bold text-foreground text-center md:text-left">
            Frequently Asked Questions
          </h2>
          <div className="space-y-4">
            {FAQS.map((item) => (
              <div key={item.question} className="bg-surface border border-border shadow-card p-5 rounded-xl">
                <h3 className="text-lg font-semibold text-foreground mb-2">{item.question}</h3>
                <p className="text-textSecondary text-sm md:text-base">{item.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="bg-primary/10 border border-primary/20 p-6 rounded-xl text-center">
          <p className="text-primaryText font-medium text-lg">
            EduCrate aims to be a reliable academic companion for KTU 2024 Scheme students by keeping quality study resources accessible in one centralized platform.
          </p>
        </div>
      </article>
    </Layout>
  );
}
