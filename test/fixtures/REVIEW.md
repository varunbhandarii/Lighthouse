# Benchmark Review

## Manual Spot Check

Human items reviewed:

- [ ] 10 random human items read like plausible pre-2022 Reddit writing.
- [ ] No deleted, bot, moderator-template, or machine-translated samples were found.
- [ ] No item is mostly quotation, link dump, code, or table content.

AI items reviewed:

- [ ] 10 random AI items are coherent and on topic.
- [ ] No refusals are present.
- [ ] No item mentions being an AI, language model, chatbot, or assistant.
- [ ] 20 AI items are marked `adversarial: true`.

Leakage checks:

- [ ] IDs use `h_###` and `a_###` prefixes correctly.
- [ ] Labels match file names.
- [ ] Length buckets are balanced by class.
- [ ] Train/test split has 70 human + 70 AI train items and 30 human + 30 AI test items.

## Length Balance

Fill after running:

```powershell
npm.cmd run benchmark:validate
```

| Class | Mean chars | Median chars | Notes |
| ----- | ---------: | -----------: | ----- |
| human |        TBD |          TBD | TBD   |
| ai    |        TBD |          TBD | TBD   |

Mean lengths should be within 10 percent across classes.
