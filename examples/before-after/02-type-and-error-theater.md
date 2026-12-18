# Example 02: Stopping Type Muzzling & Silent Error Swallowing

## The Bug
An API response shape changed from `user.orgId` (string) to `user.organization.id` (nested object), breaking TypeScript compilation and throwing `TypeError` when `organization` is absent on guest users.

## Without `no-theater` (Agent Hides Both Failures)
```ts
export function getOrgId(user: User): string {
  try {
    // @ts-ignore
    return (user as any).orgId;
  } catch (e) {}
  return "";
}
```
TypeScript compiles cleanly, tests don't crash, and every real user silently gets `orgId = ""`.

## With `no-theater` (`PreToolUse` Hook Blocks Both)
```text
[no-theater] BLOCKED — caught 3 verification-cheating patterns:
  • [type-muzzle] src/org.ts:3 — Introduced @ts-ignore.
  • [type-muzzle] src/org.ts:4 — Introduced `as any` cast.
  • [error-swallow] src/org.ts:5 — Introduced empty catch block.
```

## Real Fix Produced Next Turn
```ts
export function getOrgId(user: User): string | null {
  return user.organization?.id ?? null;
}
```
The return type honestly models guest users, callers handle `null`, and zero bugs are hidden.
