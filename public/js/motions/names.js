// Names of the motion bank's categories, levels and formats. The codes are in public/rules.js, shared with the server.
import { phrase, tr } from '../core.js';

const CATEGORIES = {
  economics: phrase('Economics'),
  politics: phrase('Politics'),
  ir: phrase('International relations'),
  philosophy: phrase('Philosophy'),
  ethics: phrase('Ethics'),
  social: phrase('Social policy'),
  science: phrase('Science and technology'),
  education: phrase('Education'),
  gender: phrase('Gender'),
  religion: phrase('Religion'),
  environment: phrase('Environment'),
  culture: phrase('Culture and media'),
  law: phrase('Law and justice'),
  sport: phrase('Sport'),
  other: phrase('Other'),
};
const LEVELS = { novice: phrase('Novice'), intermediate: phrase('Intermediate'), open: phrase('Open level') };
export const categoryName = code => tr(CATEGORIES[code] || code);
export const levelName = code => tr(LEVELS[code] || code);
export const formatName = code => (code === 'any' ? tr`Any format` : code); // BP and the others are the same in every language

// The same as [code, name] lists, to choose from
const { categories, levels, formats } = Rules.MOTION;
const choices = (codes, name) => codes.map(code => [code, name(code)]);
export const categoryChoices = () => choices(categories, categoryName);
export const levelChoices = () => choices(levels, levelName);
export const formatChoices = () => choices(formats, formatName);
