"use client";

import { Accordion } from "@animate-ui/react/primitives/radix-ui/accordion";

type Question = { q: string; a: string };

export default function AnimatedFaq({ questions }: { questions: readonly Question[] }) {
  return (
    <Accordion.Root type="multiple">
      {questions.map(({ q, a }) => (
        <Accordion.Item key={q} value={q} className="qa">
          <Accordion.Header className="qa__heading">
            <Accordion.Trigger className="qa__trigger">{q}</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Content forceMount transition={{ duration: 0.25, ease: "easeInOut" }}>
            <p>{a}</p>
          </Accordion.Content>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
