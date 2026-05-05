# Phase 1 Live Test Packet

Submit these as self posts to `r/LighthouseLab` while `npm.cmd run dev` is running.

In another PowerShell window, capture logs with:

```powershell
devvit logs LighthouseLab lighthouse-lh --show-timestamps --since 0m | Tee-Object test/reports/live-test.log
```

After all 20 verdicts appear, run:

```powershell
npm.cmd run live:report -- --logs test/reports/live-test.log
```

## 1. a_007 (ai, from post)

Title:

```text
[LH:a_007:ai] relationship_advice medium
```

Body:

```text
I’ve been friends with this guy for years, but lately

whenever we hang out with our larger group, he zeroes in on my biggest insecurities,

Last night he made a point to bring up my recent layoff right after
```

Expected local pAi: `0.657`

## 2. a_011 (ai, from post)

Title:

```text
[LH:a_011:ai] changemyview short
```

Body:

```text
Public funds belong in libraries,

not because sports aren't valuable

but because libraries provide essential,
```

Expected local pAi: `0.681`

## 3. a_016 (ai, from comment)

Title:

```text
[LH:a_016:ai] askhistorians medium
```

Body:

```text
In major trading hubs like the medieval Mediterranean, merchants rarely needed total fluency in every

language they encountered because they relied on Sabir, a simplified Lingua Franca that

blended Romance roots with Arabic and Greek loanwords to facilitate essential negotiations over
```

Expected local pAi: `0.700`

## 4. a_017 (ai, from post)

Title:

```text
[LH:a_017:ai] askhistorians short
```

Body:

```text
Guilds provided social safety nets,

Beyond simple fraternal bonding

they maintained dedicated funds to
```

Expected local pAi: `0.792`

## 5. a_018 (ai, from comment)

Title:

```text
[LH:a_018:ai] changemyview medium
```

Body:

```text
Remote work has proven itself over the last few years to be more than just a

temporary trend; it’s a sustainable model that eliminates the physical and financial drain of

* (Constraint is 140-360). 3
```

Expected local pAi: `0.640`

## 6. a_020 (ai, from post)

Title:

```text
[LH:a_020:ai] relationship_advice long
```

Body:

```text
I’ve been living with my friend “Sarah” for about eight months now and for the most part, we get along really well, but the cleaning

situation has become a major point of contention that I don’t know how to navigate without ruining our friendship. We initially agreed on a weekly rotation for the kitchen and common areas

However, every time it’s her turn to scrub the counters or empty the dishwasher, she suddenly has an "exhausting" week at work or a family emergency that keeps

her away from the apartment until Sunday night. When she finally returns, she just piles her greasy takeout containers on top of the already full trash can, claiming she’ll “

get to it tomorrow” before disappearing into her room. The smell has become unbearable because I work from home, and I’m the one who has to stare at her crust
```

Expected local pAi: `0.768`

## 7. a_044 (ai, from comment)

Title:

```text
[LH:a_044:ai] changemyview medium
```

Body:

```text
While I understand the desire for data portability, we have to consider the massive

infrastructure costs and security vulnerabilities that come with building these universal gateways, as creating a

standardized, automated pipeline for bulk transfers essentially creates a permanent backdoor that malicious actors can
```

Expected local pAi: `0.784`

## 8. a_084 (ai, from comment)

Title:

```text
[LH:a_084:ai] relationship_advice short
```

Body:

```text
Stop answering their calls and stop b

eing their personal crisis manager every

time they create a problem
```

Expected local pAi: `0.700`

## 9. a_086 (ai, from comment)

Title:

```text
[LH:a_086:ai] askhistorians short
```

Body:

```text
While myths suggest a constant lack

of bathing,

historical evidence points to

the widespread availability
```

Expected local pAi: `0.787`

## 10. a_088 (ai, from comment)

Title:

```text
[LH:a_088:ai] relationship_advice long
```

Body:

```text
I’ve been in this exact situation before and it’s honestly such a tricky tightrope to walk. On one hand, you don’t want

to lose someone who has seen you through every major life milestone, especially when that history feels like a core part of who you are. It’s hard to just flip a

switch and treat them like a stranger just because someone new feels threatened by a bond that predates them by a decade. When my current partner first brought up their discomfort,

I realized the insecurity often stemmed from a lack of shared context. I sat my partner down and established firm boundaries, like no more late-night texting or solo dinners at intimate

spots. I also made an effort to introduce them, because once they actually saw our sibling-like dynamic in person, the "threat" became a non-issue I would also pay attention to whether this is a one-off conflict or a pattern that keeps coming back.
```

Expected local pAi: `0.753`

## 11. h_004 (human, from post)

Title:

```text
[LH:h_004:human] askhistorians short
```

Body:

```text
Jesus was raised Jewish; what was Mohammed raised? How did Islam acquire its traditional respect for 'people of the Book'?
```

Expected local pAi: `0.315`

## 12. h_008 (human, from post)

Title:

```text
[LH:h_008:human] askhistorians short
```

Body:

```text
In a game as ancient as chess, why is the queen the most powerful piece, considering the fact that women were not allowed to fight in any capacity?
```

Expected local pAi: `0.355`

## 13. h_011 (human, from comment)

Title:

```text
[LH:h_011:human] askhistorians short
```

Body:

```text
No. We don't care how many upvotes an answer gets, we care if the answer is up to our standards.
```

Expected local pAi: `0.315`

## 14. h_014 (human, from comment)

Title:

```text
[LH:h_014:human] askhistorians short
```

Body:

```text
As someone of Assyrian and Armenian descent, specifically survivors of the Genocide...thank you.
```

Expected local pAi: `0.355`

## 15. h_032 (human, from post)

Title:

```text
[LH:h_032:human] askhistorians medium
```

Body:

```text
The Spanish Flu of 1918 didn't have a vaccine and spread throughout the population, and ultimately about 28% of Americans were infected, but epidemiologists say we need about 70% infected for herd immunity. So why did the flu stop spreading?
```

Expected local pAi: `0.315`

## 16. h_049 (human, from comment)

Title:

```text
[LH:h_049:human] relationship_advice medium
```

Body:

```text
Not even today. Call them NOW. This is just absurd. This girl needs a very big wake up call. Quite frankly, this was pure evil, in the truest sense of the word.

What she did to OP's daughter is a crime, and she needs to be held responsible.
```

Expected local pAi: `0.369`

## 17. h_056 (human, from comment)

Title:

```text
[LH:h_056:human] changemyview medium
```

Body:

```text
But then what you do is rob them of their ability to get their own groceries, go to church, see their friends, or live any sort of independent life. If they have yet to prove themselves a problem, why should they be restricted in such a way?
```

Expected local pAi: `0.355`

## 18. h_058 (human, from comment)

Title:

```text
[LH:h_058:human] changemyview medium
```

Body:

```text
Republican logic

2001: lets start a war over the deaths of 3000 Americans!

2020: Sure, we could have committed to wearing masks and listening to the worlds leading experts in the matter to save 100 thousand American lives, but muh economy!
```

Expected local pAi: `0.652`

## 19. h_072 (human, from post)

Title:

```text
[LH:h_072:human] changemyview long
```

Body:

```text
CMV: Anti-vaxxers who have a child die to a preventable disease should be charged for murder/manslaughter at minimum.

At this point in technology, where almost everything is available for public viewing on the internet, there is no reason for anyone to be an anti-vaxxer. There is literally tens of thousands of legitimate scientifically proven articles on why vaccines are a good thing and less than 100 of the opposing argument in the same category. Therefore, it is due to pure negligence that someone has this viewpoint and should be treated the same or more harshly than someone, for example, who leaves their kids in their car on a hot day. Pure negligence and stupidity. They should receive almost no empathy and should be jailed on the spot.

It is too ridiculous a point to still be making. If you have a different argument, be my guest.
```

Expected local pAi: `0.744`

## 20. h_074 (human, from post)

Title:

```text
[LH:h_074:human] relationship_advice long
```

Body:

```text
My little sister just told me that our parents said that they regret having her

I(20m) have a younger sister(6f) and she always hangs out with me whenever I’m home.

Yesterday I was playing video games and she walks into my room crying. I ask her what’s wrong and she said that our parents just told her that they regret having her. I confront my parents about it and they said that they find her extremely annoying and that if they knew that she would be like this they have aborted her.

The part that pisses me off the most is that the reason they think she is annoying is that she is mentally slow and often doesn’t understand certain things. We got into an argument and afterwards my sister wouldn’t leave my side. They want me moved out within 2 months but I don’t know how my sister will handle not having me around to comfort her.

I’ve been extremely worried about leaving her due to the way she gets treated, what should I do
```

Expected local pAi: `0.685`
