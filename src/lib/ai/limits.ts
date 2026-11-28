/**
 * How much of what a visitor types the Ask and Agenda routes read. Their fields hold no more (maxLength), so nothing
 * typed is dropped unseen on the way. The drafter's notes are the message itself: the drafter reads them whole, up to
 * the message field's own MAX_LENGTH.message (ruling 132a).
 */
export const MAX_QUESTION_CHARS = 500;
export const MAX_GOAL_CHARS = 500;
