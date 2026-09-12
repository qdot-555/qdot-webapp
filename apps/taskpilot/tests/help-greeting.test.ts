import { describe, expect, it } from "vitest";
import { greetingReply, isGreeting } from "@/lib/help/greeting";
import { HELP_TOPICS, STARTER_QUESTIONS } from "@/lib/help/registry";

describe("isGreeting", () => {
  it("recognises the ways people say hello", () => {
    for (const hello of [
      "hi",
      "Hi",
      "hii",
      "hey",
      "Hey!",
      "heyy",
      "hello",
      "Hello there",
      "hlo",
      "yo",
      "namaste",
      "good morning",
      "Good Evening!",
      "how are you",
      "how are you?",
      "whats up",
      "sup",
      "hi there",
      "hey bro",
      "anyone there?",
    ]) {
      expect(isGreeting(hello), hello).toBe(true);
    }
  });

  it("leaves a real question to the model, hello or not", () => {
    // The greeting on the front does not make it small talk — there is a
    // question behind it and it deserves an answer.
    for (const question of [
      "hi how do i create a board",
      "hello can i invite someone to my team",
      "hey why is my item missing from the shop",
      "how do i add a task",
      "what is the weather in bengaluru",
      "good morning i need help with billing",
    ]) {
      expect(isGreeting(question), question).toBe(false);
    }
  });

  it("does not mistake a starter question or a help topic for hello", () => {
    for (const question of [
      ...STARTER_QUESTIONS.map((starter) => starter.question),
      ...HELP_TOPICS.map((topic) => topic.question),
    ]) {
      expect(isGreeting(question), question).toBe(false);
    }
  });
});

describe("greetingReply", () => {
  it("says hello back by first name, and asks what they need", () => {
    const reply = greetingReply("Shashidhara Gowda");
    expect(reply.startsWith("Hey Shashidhara!")).toBe(true);
    expect(reply).toContain("What would you like to know?");
  });

  it("still greets when there is no name to use", () => {
    for (const nameless of ["", "   ", null, undefined]) {
      const reply = greetingReply(nameless);
      expect(reply.startsWith("Hey!")).toBe(true);
      // Never "Hey there" or "Hey null" — the hello stands on its own.
      expect(reply).not.toMatch(/null|undefined/);
    }
  });
});
