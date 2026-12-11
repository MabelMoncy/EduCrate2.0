import React, { useMemo } from 'react';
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
      'EduCrate focuses exclusively on the KTU B.Tech 2024 Scheme across Semesters S1 through S8. Subjects and resource folders for S1–S5 are actively populated, with S6–S8 structured for upcoming semesters.',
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
            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://educrate20.vercel.app/' },
            { '@type': 'ListItem', position: 2, name: 'About', item: 'https://educrate20.vercel.app/about' },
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
      <article className="max-w-4xl mx-auto md:mx-0 space-y-10 text-gray-300 leading-relaxed">
        <header className="mb-8 text-center md:text-left mt-4 md:mt-0">
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-2">About EduCrate 2.0</h1>
          <p className="text-textMuted max-w-2xl mx-auto md:mx-0">
            A centralized digital repository for KTU B.Tech 2024 Scheme notes, PYQs, and study materials.
          </p>
        </header>

        <section aria-labelledby="what-is-educrate" className="bg-surface border border-white/5 p-6 md:p-8 rounded-xl space-y-4">
          <h2 id="what-is-educrate" className="text-xl md:text-2xl font-bold text-white">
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
          <h2 id="key-features" className="text-2xl font-bold text-white mb-4 text-center md:text-left">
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
              <li key={index} className="flex items-start gap-3 bg-white/5 p-4 rounded-lg border border-white/5">
                <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center flex-shrink-0 mt-0.5">
                  ✓
                </div>
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="faq-heading" className="space-y-4">
          <h2 id="faq-heading" className="text-2xl font-bold text-white text-center md:text-left">
            Frequently Asked Questions
          </h2>
          <div className="space-y-4">
            {FAQS.map((item) => (
              <div key={item.question} className="bg-surface border border-white/5 p-5 rounded-xl">
                <h3 className="text-lg font-semibold text-white mb-2">{item.question}</h3>
                <p className="text-gray-300 text-sm md:text-base">{item.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="bg-primary/10 border border-primary/20 p-6 rounded-xl text-center">
          <p className="text-primary font-medium text-lg">
            EduCrate aims to be a reliable academic companion for KTU 2024 Scheme students by keeping quality study resources accessible in one centralized platform.
          </p>
        </div>
      </article>
    </Layout>
  );
}
