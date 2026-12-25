/**
 * The prayer loop, end to end: feed -> create -> pray -> comment -> mark
 * answered -> celebration -> the prayer under Answered. Then the owner's view
 * of their own anonymous prayer.
 *
 * The mock keeps prayers, interactions and comments in memory for one run, so
 * what the app writes is what it reads back.
 */
const ANA = { id: '33333333-3333-4333-8333-333333333333', display_name: 'Ana Flores', avatar_url: null };
const NEW_PRAYER = 'Please pray for my surgery on Friday.';
const COMMENT = 'Thank you for standing with me.';
const TESTIMONY = 'The surgery went well. God is good.';
const OWN_ANONYMOUS = 'I am struggling and have told no one. Please pray for me.';
const NO_COMMENT_NOTE = 'A comment would show your name';

const param = (request, name) =>
  new URL(request.url, 'http://127.0.0.1').searchParams.get(name) || '';

/** Applies the `eq.` and `in.()` filters the app uses on these columns. */
const filterRows = (request, rows, columns) =>
  rows.filter((row) =>
    columns.every((column) => {
      const filter = param(request, column);
      if (filter.startsWith('eq.')) return String(row[column]) === filter.slice(3);
      if (filter.startsWith('in.')) return filter.slice(4, -1).split(',').includes(String(row[column]));
      return true;
    })
  );

/** One object for `.single()`, a list otherwise. */
const rowsReply = (request, rows, status = 200) => {
  if (!(request.headers.accept || '').includes('vnd.pgrst.object')) return { status, body: rows };
  return rows.length
    ? { status, body: rows[0] }
    : { status: 406, body: { code: 'PGRST116', message: 'No rows', details: '0 rows' } };
};

const visible = (locator) => locator.locator('visible=true').first();

module.exports = {
  name: 'prayer-loop',
  signedIn: true,

  setup(mock) {
    const authors = { [ANA.id]: ANA, [mock.user.id]: { ...mock.profile, avatar_url: null } };
    const prayerRow = (fields) => ({
      privacy_level: 'public',
      location_city: null,
      location_granularity: 'hidden',
      group_id: null,
      status: 'open',
      is_anonymous: false,
      tags: [],
      images: [],
      updated_at: fields.created_at,
      ...fields,
    });
    const state = {
      prayers: [
        prayerRow({
          id: '44444444-4444-4444-8444-444444444441',
          user_id: ANA.id,
          text: 'Please pray for my mother. She starts treatment on Monday and we are all a little afraid.',
          tags: ['health_healing'],
          location_city: 'Austin',
          location_granularity: 'city',
          created_at: new Date(Date.now() - 2 * 3600e3).toISOString(),
        }),
        prayerRow({
          id: '44444444-4444-4444-8444-444444444442',
          user_id: ANA.id,
          is_anonymous: true,
          text: 'I have been out of work for four months. Pray that a door opens soon.',
          created_at: new Date(Date.now() - 26 * 3600e3).toISOString(),
        }),
        prayerRow({
          id: '44444444-4444-4444-8444-444444444443',
          user_id: ANA.id,
          status: 'answered',
          text: 'Our baby arrived safely last night. Thank you for every prayer.',
          created_at: new Date(Date.now() - 3 * 86400e3).toISOString(),
        }),
        // The signed-in user's own prayer, posted anonymously
        prayerRow({
          id: '44444444-4444-4444-8444-444444444444',
          user_id: mock.user.id,
          is_anonymous: true,
          text: OWN_ANONYMOUS,
          created_at: new Date(Date.now() - 5 * 86400e3).toISOString(),
        }),
      ],
      interactions: [],
      comments: [],
    };
    let nextId = 1;
    const newId = () => `55555555-5555-4555-8555-${String(nextId++).padStart(12, '0')}`;

    const commentsOf = (prayerId) => state.comments.filter((comment) => comment.prayer_id === prayerId);
    const interactionsOf = (prayerId) =>
      state.interactions.filter((interaction) => interaction.prayer_id === prayerId);

    /** A prayers row with the embeds the app selects. Others' anonymous prayers are not readable. */
    const readable = (prayer) => !prayer.is_anonymous || prayer.user_id === mock.user.id;
    const withEmbeds = (prayer) => ({
      ...prayer,
      user: authors[prayer.user_id],
      interactions: interactionsOf(prayer.id).map(({ type, user_id }) => ({ type, user_id })),
      comment_count: [{ count: commentsOf(prayer.id).length }],
    });

    /** A row of get_user_feed_prayers: no author on someone else's anonymous prayer. */
    const feedRow = (prayer) => {
      const hide = !readable(prayer);
      return {
        ...prayer,
        user_id: hide ? null : prayer.user_id,
        display_name: hide ? null : authors[prayer.user_id].display_name,
        avatar_url: null,
        interaction_counts: {
          pray_count: interactionsOf(prayer.id).filter(({ type }) => type === 'PRAY').length,
        },
        comment_count: commentsOf(prayer.id).length,
      };
    };

    mock.setTable('profiles', [mock.profile]);
    mock.handle('POST', /\/rpc\/get_user_feed_prayers$/, () => ({
      status: 200,
      body: state.prayers.map(feedRow),
    }));

    mock.handle('GET', /\/rest\/v1\/prayers$/, (request) =>
      rowsReply(
        request,
        filterRows(request, state.prayers.filter(readable), ['id', 'status', 'privacy_level']).map(
          withEmbeds
        )
      )
    );
    mock.handle('POST', /\/rest\/v1\/prayers$/, (request) => {
      const created = prayerRow({
        ...request.body,
        id: newId(),
        created_at: new Date().toISOString(),
      });
      state.prayers.unshift(created);
      return rowsReply(request, [withEmbeds(created)], 201);
    });
    mock.handle('PATCH', /\/rest\/v1\/prayers$/, (request) => {
      const updated = filterRows(request, state.prayers, ['id']);
      updated.forEach((prayer) => Object.assign(prayer, request.body));
      return rowsReply(request, updated);
    });

    mock.handle('GET', /\/rest\/v1\/interactions$/, (request) =>
      rowsReply(request, filterRows(request, state.interactions, ['prayer_id', 'user_id', 'type']))
    );
    mock.handle('POST', /\/rest\/v1\/interactions$/, (request) => {
      const created = { ...request.body, id: newId(), created_at: new Date().toISOString() };
      state.interactions.push(created);
      return rowsReply(request, [created], 201);
    });
    mock.handle('DELETE', /\/rest\/v1\/interactions$/, (request) => {
      const removed = filterRows(request, state.interactions, ['id', 'prayer_id', 'user_id', 'type']);
      state.interactions = state.interactions.filter((interaction) => !removed.includes(interaction));
      return { status: 204, body: null };
    });

    mock.handle('GET', /\/rest\/v1\/comments$/, (request) =>
      rowsReply(request, filterRows(request, state.comments, ['prayer_id', 'id']))
    );
    mock.handle('POST', /\/rest\/v1\/comments$/, (request) => {
      const now = new Date().toISOString();
      const created = {
        ...request.body,
        id: newId(),
        is_edited: false,
        created_at: now,
        updated_at: now,
        user: authors[request.body.user_id],
      };
      state.comments.push(created);
      return rowsReply(request, [created], 201);
    });
  },

  async run({ page, mock, screenshot: capture }) {
    // Let sheets, toasts and the segment highlight finish moving first
    const screenshot = async (step) => {
      await page.waitForTimeout(500);
      await capture(step);
    };
    const button = (name) => visible(page.getByRole('button', { name, exact: true }));
    const tab = (name) => visible(page.getByRole('tab', { name, exact: true }));
    const text = (value) => visible(page.getByText(value));

    // Feed: a named prayer, an anonymous one and an answered one
    await text('Please pray for my mother.').waitFor();
    await text('Anonymous').waitFor();
    if (await page.getByText('Ana Flores').count() !== 2) {
      throw new Error('the anonymous prayer must not show its author');
    }
    await screenshot('1-feed');

    await tab('Answered').click();
    await text('Our baby arrived safely').waitFor();
    await text('Please pray for my mother.').waitFor({ state: 'hidden' });
    await screenshot('2-answered-before');
    await tab('Following').click();
    await text('Please pray for my mother.').waitFor();

    // Create: an empty prayer is refused next to the field, then a real one is shared
    await tab('Create').click();
    await text('Prayer Request').click();
    await button('Share prayer').scrollIntoViewIfNeeded();
    await screenshot('3-create-options');
    await button('Share prayer').click();
    await text('Write your prayer before sharing it.').waitFor();
    await screenshot('3-create-error');

    await visible(page.getByLabel('Your prayer')).fill(NEW_PRAYER);
    await button('Health & Healing').click();
    await screenshot('4-create-filled');
    await button('Share prayer').click();
    await text(NEW_PRAYER).waitFor();
    await tab('Following').waitFor();
    await screenshot('5-created');

    // Pray: the new prayer is the first card
    await button('Pray for this').click();
    await button('You prayed for this').waitFor();
    await screenshot('6-prayed');

    // Comment on the prayer's own screen
    await text(NEW_PRAYER).click();
    await button('Dismiss message').click();
    const commentField = visible(page.getByLabel('Add a comment'));
    await commentField.fill(COMMENT);
    await button('Post comment').click();
    await text(COMMENT).waitFor();
    await screenshot('7-commented');

    // Mark answered, with a testimony
    await button('Mark as answered').click();
    await visible(page.getByLabel('Your testimony (optional)')).fill(TESTIMONY);
    await screenshot('8-answer-sheet');
    await button("Yes, it's answered").click();
    await text('Prayer answered').waitFor();
    await text('1 person prayed with you').waitFor();
    await screenshot('9-celebration');

    await button('Done').click();
    await text('Prayer answered').waitFor({ state: 'hidden' });
    await text('Answered prayer').waitFor();
    await text(TESTIMONY).waitFor();
    if (await page.getByRole('button', { name: 'Mark as answered', exact: true }).count()) {
      throw new Error('an answered prayer must not offer "Mark as answered" again');
    }
    await screenshot('10-answered-prayer');

    // It is saved: the Answered feed, read fresh from the backend, has it
    await visible(page.getByLabel('Go back')).click();
    await tab('Answered').click();
    await text('Our baby arrived safely').waitFor();
    await text(NEW_PRAYER).waitFor();
    await screenshot('11-answered-feed');

    // The owner of an anonymous prayer: their name is nowhere on its screen,
    // and there is no way to comment or to add a testimony, which would name them
    const shown = (locator) => locator.locator('visible=true').count();
    await tab('Following').click();
    await text(OWN_ANONYMOUS).click();
    await text(NO_COMMENT_NOTE).waitFor();
    if (await shown(page.getByText(mock.profile.display_name))) {
      throw new Error('an anonymous prayer must not show its owner their own name');
    }
    if (await shown(page.getByLabel('Add a comment'))) {
      throw new Error('the owner of an anonymous prayer must not get a comment field');
    }

    // "Comment" on the card has nothing to focus, so it says why
    await button('Comment on prayer').click();
    await page.getByText(NO_COMMENT_NOTE).locator('visible=true').nth(1).waitFor();
    await screenshot('12-anonymous-owner');
    await button('Dismiss message').click();

    await button('Mark as answered').click();
    await button("Yes, it's answered").waitFor();
    if (await shown(page.getByLabel('Your testimony (optional)'))) {
      throw new Error('an anonymous prayer must not offer a testimony');
    }
    await screenshot('13-anonymous-answer-sheet');
  },
};
