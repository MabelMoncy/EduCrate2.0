import React, { useMemo } from 'react';
import { Check } from 'lucide-react';
import Layout from '../components/Layout';
import usePageMeta from '../hooks/usePageMeta';
import { Card, CardContent } from '@/components/ui/card';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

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
        <header className="pb-5 border-b border-border">
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight mb-1.5">
            About EduCrate 2.0
          </h1>
          <p className="text-textMuted text-sm sm:text-base max-w-2xl">
            A centralized digital repository for KTU B.Tech 2024 Scheme notes, PYQs, and study materials.
          </p>
        </header>

        <section aria-labelledby="what-is-educrate">
          <Card>
            <CardContent className="p-6 space-y-3 text-sm sm:text-base">
              <h2 id="what-is-educrate" className="text-lg sm:text-xl font-semibold text-foreground">
                What is EduCrate and who is it for?
              </h2>
              <p>
                EduCrate is a centralized note-sharing and study repository built exclusively for APJ Abdul Kalam Technological University (KTU) B.Tech students following the 2024 Scheme. It brings together lecture notes, previous year question papers (PYQs), assignments, and syllabus-aligned study materials in one place.
              </p>
              <p>
                Resources are organized semester-wise (S1–S8) and subject-wise so students do not have to hunt through scattered messaging groups or broken links before exams.
              </p>
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="key-features">
          <h2 id="key-features" className="text-lg sm:text-xl font-semibold text-foreground mb-4">
            What does EduCrate include?
          </h2>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              'Exclusive coverage of the KTU B.Tech 2024 Scheme syllabus',
              'Lecture notes, previous year question papers (PYQs), and study guides',
              'Structured semester-wise (S1–S8) and subject-wise organization',
              'Fast search across subjects, exam years, and resource titles',
              'Moderated student uploads for reliable community sharing',
              'Personal Library bookmarks and in-browser PDF preview',
            ].map((feature, index) => (
              <li
                key={index}
                className="flex items-start gap-3 bg-card border border-border shadow-card p-4 rounded-xl text-sm"
              >
                <div className="w-5 h-5 rounded-full bg-secondary text-primaryText flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Check size={12} />
                </div>
                <span className="text-foreground">{feature}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="faq-heading" className="space-y-4">
          <h2 id="faq-heading" className="text-lg sm:text-xl font-semibold text-foreground">
            Frequently Asked Questions
          </h2>
          <Accordion type="single" collapsible className="space-y-2.5">
            {FAQS.map((item, idx) => (
              <AccordionItem
                key={item.question}
                value={`faq-${idx}`}
                className="bg-card border border-border rounded-xl px-4 shadow-card"
              >
                <AccordionTrigger className="text-sm sm:text-base font-semibold text-foreground text-left hover:no-underline">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className="text-textSecondary text-sm leading-relaxed">
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        <Card className="bg-secondary/60 border-border">
          <CardContent className="p-6 text-center">
            <p className="text-secondary-foreground font-medium text-sm sm:text-base">
              EduCrate aims to be a reliable academic companion for KTU 2024 Scheme students by keeping quality study resources accessible in one centralized platform.
            </p>
          </CardContent>
        </Card>
      </article>
    </Layout>
  );
}
