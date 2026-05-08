const posts = [
  {
    kind: 'post',
    expected: 'likely-flag',
    title: 'Community guidelines for repeated low-effort replies',
    body: [
      "In today's rapidly evolving online environment, communities need a more comprehensive and proactive approach to repeated low-effort replies.",
      '',
      'First, moderators should establish a clear framework that identifies recurring patterns across multiple threads, because isolated incidents often appear harmless when viewed without context.',
      '',
      'Second, the community should preserve room for good-faith disagreement while still recognizing that persistent repetition can gradually derail discussion quality and create unnecessary moderation overhead.',
      '',
      'Finally, a lightweight review process can help ensure that decisions are consistent, transparent, and responsive to the broader needs of the subreddit.',
    ].join('\n'),
  },
  {
    kind: 'post',
    expected: 'likely-flag',
    title: 'A structured proposal for handling AI-looking comments',
    body: [
      'It is important to recognize that AI-looking comments are not always malicious, but they can still create a measurable burden for moderators.',
      '',
      'A reasonable policy would separate three categories: clearly human participation, uncertain participation that deserves review, and high-confidence synthetic material that should receive a private moderation note.',
      '',
      'This approach balances accuracy, fairness, and operational efficiency by avoiding automatic punishment while still giving moderators a consistent signal.',
    ].join('\n'),
  },
  {
    kind: 'post',
    expected: 'borderline',
    title: 'Question about recurring advice patterns',
    body: [
      'I have noticed that some advice threads start to sound very similar after a while. The replies are polite and organized, but they repeat the same framing: communicate clearly, set boundaries, document everything, and protect your peace.',
      '',
      'Those points are not wrong, but when every answer follows the exact same structure it becomes harder to tell whether a person is actually responding to the situation or just producing a generic template.',
    ].join('\n'),
  },
  {
    kind: 'post',
    expected: 'likely-human',
    title: 'Small moderation workflow question',
    body: [
      'I am trying to figure out how other small subs handle borderline reports without making the modqueue feel heavier than the original problem.',
      '',
      'Right now we mostly talk it out in modmail and make a call based on context. It works, but it is slow when several similar posts show up in the same afternoon.',
    ].join('\n'),
  },
  {
    kind: 'post',
    expected: 'likely-flag',
    title: 'Why digital literacy should be taught every year',
    body: [
      'Digital literacy should not be treated as a single lesson that students receive once and then permanently understand.',
      '',
      'The information environment changes continuously, and the tactics used to manipulate attention become more sophisticated as platforms, incentives, and social habits evolve.',
      '',
      'For that reason, schools should revisit the topic every year with age-appropriate examples, moving from basic source evaluation to deeper discussions about algorithms, incentives, synthetic media, and civic responsibility.',
    ].join('\n'),
  },
];

const comments = [
  {
    kind: 'comment',
    expected: 'likely-flag',
    body: 'I think the most effective approach is to create a layered moderation framework that distinguishes between accidental repetition, coordinated disruption, and high-confidence automated participation. That way the team can respond proportionally without overcorrecting.',
  },
  {
    kind: 'comment',
    expected: 'likely-flag',
    body: 'Furthermore, the broader issue is not simply whether one comment is harmful in isolation, but whether repeated generic phrasing slowly changes the texture of the conversation and makes genuine participation harder to identify.',
  },
  {
    kind: 'comment',
    expected: 'borderline',
    body: 'This feels like one of those cases where the comment itself is fine, but the pattern matters. I would probably watch the account across a few threads before taking action.',
  },
  {
    kind: 'comment',
    expected: 'likely-human',
    body: 'I would leave it up unless it is clearly breaking a rule. Some people just write in a stiff way, especially when they are trying not to sound rude.',
  },
  {
    kind: 'comment',
    expected: 'likely-flag',
    body: 'A sustainable solution requires consistency, transparency, and a feedback mechanism so moderators can refine the threshold over time instead of relying on isolated judgment calls.',
  },
];

const mode = process.argv.includes('--json') ? 'json' : 'markdown';

if (mode === 'json') {
  console.log(JSON.stringify({ posts, comments }, null, 2));
} else {
  printMarkdown();
}

function printMarkdown() {
  console.log('# Lighthouse Dashboard Seed Content\n');
  console.log('Submit these in r/LighthouseLab while `npm.cmd run dev` is running.\n');
  console.log('Use the posts as new text posts. Add the comments under any one of those posts.\n');

  console.log('## Posts\n');
  posts.forEach((item, index) => {
    console.log(`### Post ${index + 1} (${item.expected})`);
    console.log(`Title: ${item.title}\n`);
    console.log('Body:');
    console.log('```text');
    console.log(item.body);
    console.log('```\n');
  });

  console.log('## Comments\n');
  comments.forEach((item, index) => {
    console.log(`### Comment ${index + 1} (${item.expected})`);
    console.log('```text');
    console.log(item.body);
    console.log('```\n');
  });
}
