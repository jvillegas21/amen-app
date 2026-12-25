module.exports = {
  name: 'boot-signed-out',
  async run({ page, screenshot }) {
    await page.getByText('Amen', { exact: true }).waitFor();
    await screenshot('welcome');
  },
};
