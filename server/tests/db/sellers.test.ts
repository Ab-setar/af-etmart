import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Client } from 'pg';
import { addApplication, addStore, addUser } from './factories.ts';
import { withMigratedSchema } from './schema.ts';

async function setup(client: Client) {
  const seller = await addUser(client, 'seller@example.test');
  const admin = await addUser(client, 'admin@example.test', 'admin');
  const reviewed = { reviewed_by: admin.id, reviewed_at: new Date() };
  return { seller, admin, reviewed };
}

test('a new application is pending', async () => {
  await withMigratedSchema(async (client) => {
    const { seller } = await setup(client);

    const application = await addApplication(client, seller.id);

    assert.equal(application.status, 'pending');
  });
});

test('review details must match the application status', async () => {
  await withMigratedSchema(async (client) => {
    const { seller, admin, reviewed } = await setup(client);
    const review = 'seller_applications_review_check';
    const reason = 'seller_applications_reason_matches_status_check';
    const cases: [Record<string, unknown>, string][] = [
      [{ status: 'approved' }, review],
      [{ status: 'approved', reviewed_by: admin.id }, review],
      [{ ...reviewed }, review],
      [{ status: 'rejected', ...reviewed }, reason],
      [{ status: 'approved', rejection_reason: 'No', ...reviewed }, reason],
    ];

    for (const [values, constraint] of cases) {
      await assert.rejects(addApplication(client, seller.id, values), { constraint });
    }
  });
});

test('only a rejected applicant can apply again', async () => {
  await withMigratedSchema(async (client) => {
    const { seller, reviewed } = await setup(client);
    await addApplication(client, seller.id, {
      status: 'rejected',
      rejection_reason: 'Unreadable license',
      ...reviewed,
    });
    await addApplication(client, seller.id);

    await assert.rejects(addApplication(client, seller.id), {
      constraint: 'seller_applications_one_open_per_user_key',
    });
  });
});

test("a store cannot use another user's application", async () => {
  await withMigratedSchema(async (client) => {
    const { seller, reviewed } = await setup(client);
    const other = await addUser(client, 'other@example.test');
    const application = await addApplication(client, seller.id, {
      status: 'approved',
      ...reviewed,
    });

    await assert.rejects(addStore(client, other.id, application.id), {
      constraint: 'seller_profiles_application_owner_fkey',
    });
  });
});

test('store values are constrained', async () => {
  await withMigratedSchema(async (client) => {
    const { seller, reviewed } = await setup(client);
    const application = await addApplication(client, seller.id, {
      status: 'approved',
      ...reviewed,
    });
    const cases: [Record<string, unknown>, string][] = [
      [{ slug: 'Bad Slug' }, 'seller_profiles_slug_check'],
      [{ delivery_fee_santim: -1 }, 'seller_profiles_delivery_fee_check'],
      [{ status: 'closed' }, 'seller_profiles_status_check'],
    ];

    for (const [values, constraint] of cases) {
      await assert.rejects(addStore(client, seller.id, application.id, values), { constraint });
    }
  });
});

test('store names are unique regardless of letter case', async () => {
  await withMigratedSchema(async (client) => {
    const { seller, reviewed } = await setup(client);
    const other = await addUser(client, 'other@example.test');
    const approved = { status: 'approved', ...reviewed };
    const first = await addApplication(client, seller.id, approved);
    const second = await addApplication(client, other.id, approved);
    await addStore(client, seller.id, first.id);

    await assert.rejects(
      addStore(client, other.id, second.id, { store_name: 'TEST STORE', slug: 'second' }),
      { constraint: 'seller_profiles_store_name_lower_key' },
    );
  });
});
