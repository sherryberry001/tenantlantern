# Guardian AI

Guardian AI answers questions about the latest assessment and links to the controls it used.

## Without a provider

This is the default. Fixed rules on the server put the answer together, and nothing is sent anywhere. The label says "Local rules".

## With a provider

Azure OpenAI:

```bash
AI_PROVIDER=azure-openai
AI_ENDPOINT=https://<resource>.openai.azure.com
AI_MODEL=<deployment name>
AI_API_KEY=<key>
```

Any endpoint that follows the OpenAI chat format:

```bash
AI_PROVIDER=openai-compatible
AI_ENDPOINT=https://<host>/v1
AI_MODEL=<model>
AI_API_KEY=<key>
```

The provider may charge for each question. These adapters are tested against simulated responses, not against a paid service.

## What is sent

Control IDs, titles, results and counts, plus your question. Names, accounts, object IDs and tokens are left out. E-mail addresses and IDs in your question are removed too, but names you type are not, so avoid them.

## Safeguards

- The model has no tools. It cannot change anything or read more data.
- Data from the tenant is marked as data, not instructions.
- An answer that mentions a control outside the assessment is thrown away, and you get the local answer with a note.
- If the provider fails, the page says so.

An owner can turn Guardian AI off for the workspace. A model can still be wrong, so check important answers against the evidence.
