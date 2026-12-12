import { defineConfig } from 'vitepress'

export default defineConfig({
  title: 'TaskPilot Docs',
  description: 'Explore the TaskPilot product guide, feature tours, and practical workflows.',

  themeConfig: {
    logo: '/brand-mark.svg',

    nav: [
      { text: 'Home', link: '/' },
      { text: 'Get started', link: '/guide/' },
      { text: 'Using TaskPilot', link: '/using/dashboard' },
      { text: 'Help', link: '/help/faq' },
    ],

    sidebar: {
      '/guide/': [
        {
          text: 'Get started',
          items: [
            { text: 'What is TaskPilot?', link: '/guide/' },
            { text: 'Your first steps', link: '/guide/getting-started' },
            { text: 'Switching workspaces', link: '/guide/switching-workspaces' },
          ],
        },
        {
          text: 'Reference',
          items: [{ text: 'Route map', link: '/guide/route-map' }],
        },
      ],
      '/using/': [
        {
          text: 'Using TaskPilot',
          items: [
            { text: 'Dashboard', link: '/using/dashboard' },
            { text: 'Boards & columns', link: '/using/boards' },
            { text: 'Tasks', link: '/using/tasks' },
            { text: 'Workload', link: '/using/workload' },
            { text: 'Reports', link: '/using/reports' },
            {
              text: 'Billing',
              collapsed: false,
              items: [
                { text: 'Overview & navigation', link: '/using/billing' },
                { text: 'Invoices', link: '/using/billing-invoices' },
                { text: 'Quotations', link: '/using/billing-quotations' },
                { text: 'Credit & debit notes', link: '/using/billing-notes' },
                { text: 'Delivery challans', link: '/using/billing-challans' },
                { text: 'Payments & settings', link: '/using/billing-payments-and-settings' },
              ],
            },
            { text: 'Team & roles', link: '/using/team-and-roles' },
            { text: 'Collaboration', link: '/using/collaboration' },
            { text: 'Organization', link: '/using/organization' },
            { text: 'Organization Operations', link: '/using/business-operations' },
            { text: 'Customers', link: '/using/customers' },
            { text: 'Customer Portal', link: '/using/customer-portal' },
            { text: 'Credential Vault', link: '/using/credentials' },
            { text: 'Profile & security', link: '/using/profile-and-security' },
            { text: 'Notifications & Mentions', link: '/using/notifications-and-mentions' },
            { text: 'Global Search', link: '/using/search' },
            { text: 'Catalogue', link: '/using/catalogue' },
            { text: 'Marketplace', link: '/using/marketplace' },
            { text: 'File storage', link: '/using/storage-integration' },
            { text: 'Files', link: '/using/files' },
          ],
        },
      ],
      '/help/': [
        {
          text: 'Help',
          items: [
            { text: 'FAQ', link: '/help/faq' },
            { text: 'Glossary', link: '/help/glossary' },
          ],
        },
      ],
    },

    search: {
      provider: 'local',
    },

    footer: {
      message: 'TaskPilot product help',
      copyright: 'Copyright © 2024–present TaskPilot',
    },
  },
})
