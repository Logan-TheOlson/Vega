/** Words from people in the history of looking at the sky, shown on the day line when nothing more is on today. Kept short, so they fit under the line. */
export type Quote = { text: string; by: string };

export const QUOTES: Quote[] = [
  { text: 'It is a beautiful and delightful sight to behold the body of the Moon.', by: 'Galileo Galilei' },
  { text: 'Mathematics is the language in which God has written the universe.', by: 'Galileo Galilei' },
  { text: "I've loved the stars too fondly to be fearful of the night.", by: 'Sarah Williams, The Old Astronomer' },
  { text: 'Sky-bound was the mind, earth-bound the body rests.', by: 'Johannes Kepler, his epitaph' },
  { text: 'Where there is matter, there is geometry.', by: 'Johannes Kepler' },
  { text: 'Nature uses as little as possible of anything.', by: 'Johannes Kepler' },
  { text: 'I much prefer the sharpest criticism of a single intelligent man to the thoughtless approval of the masses.', by: 'Johannes Kepler' },
  { text: 'Astronomy compels the soul to look upwards and leads us from this world to another.', by: 'Plato, The Republic' },
  { text: 'We are a way for the cosmos to know itself.', by: 'Carl Sagan' },
  { text: 'The cosmos is within us. We are made of star-stuff.', by: 'Carl Sagan' },
  { text: 'Across the sea of space, the stars are other suns.', by: 'Carl Sagan' },
  { text: 'Extraordinary claims require extraordinary evidence.', by: 'Carl Sagan' },
  { text: 'Imagination will often carry us to worlds that never were. But without it we go nowhere.', by: 'Carl Sagan' },
  { text: 'For small creatures such as we the vastness is bearable only through love.', by: 'Carl Sagan' },
  { text: "Look again at that dot. That's here. That's home. That's us.", by: 'Carl Sagan' },
  { text: 'Science progresses best when observations force us to alter our preconceptions.', by: 'Vera Rubin' },
  { text: "The ratio of dark to luminous matter is about ten. That's probably a good number for the ratio of our ignorance to our knowledge.", by: 'Vera Rubin' },
  { text: 'Equipped with his five senses, man explores the universe around him and calls the adventure Science.', by: 'Edwin Hubble' },
  { text: 'Look up at the stars and not down at your feet.', by: 'Stephen Hawking' },
  { text: 'If I have seen further, it is by standing on the shoulders of giants.', by: 'Isaac Newton' },
  { text: 'We especially need imagination in science.', by: 'Maria Mitchell' },
  { text: 'Do not look at stars as bright spots only. Try to take in the vastness of the universe.', by: 'Maria Mitchell' },
  { text: 'There is stardust in your veins. We are literally, ultimately children of the stars.', by: 'Jocelyn Bell Burnell' },
  { text: 'That\'s one small step for man, one giant leap for mankind.', by: 'Neil Armstrong' },
  { text: 'Magnificent desolation.', by: 'Buzz Aldrin, on the Moon' },
  { text: 'I see Earth! It is so beautiful!', by: 'Yuri Gagarin' },
  { text: 'We are all connected: to each other biologically, to the earth chemically, to the rest of the universe atomically.', by: 'Neil deGrasse Tyson' }
];

/** One of them, chosen by `seed` (a number from 0 up to 1), as a line: “words” — who. */
export function quoteLine(seed: number): string {
  const q = QUOTES[Math.min(QUOTES.length - 1, Math.floor(seed * QUOTES.length))];
  return `“${q.text}” — ${q.by}`;
}
