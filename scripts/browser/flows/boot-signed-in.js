module.exports = {
  name: 'boot-signed-in',
  signedIn: true,
  setup(mock) {
    mock.setTable('profiles', [mock.profile]);
    // Home opens on the following feed, which comes from a database function
    mock.handle('POST', /\/rpc\/get_user_feed_prayers$/, () => ({
      status: 200,
      body: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          user_id: mock.user.id,
          text: 'Please pray for my family this week.',
          privacy_level: 'public',
          status: 'open',
          location_granularity: 'hidden',
          is_anonymous: false,
          created_at: '2026-01-01T00:00:00Z',
          display_name: mock.profile.display_name,
          avatar_url: null,
          comment_count: 0,
          interaction_counts: {},
        },
      ],
    }));
  },
  async run({ page, screenshot }) {
    await page.getByText('Please pray for my family this week.').first().waitFor();
    await screenshot('home');
  },
};
