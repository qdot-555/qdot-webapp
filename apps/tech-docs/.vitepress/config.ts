import { defineConfig } from 'vitepress'

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: "TaskPilot",
  description: "Documentation for TaskPilot - A Modern Task Management Platform",
  
  head: [
    ['link', { rel: 'icon', href: '/favicon.ico' }]
  ],

  themeConfig: {
    // https://vitepress.dev/reference/default-theme-config
    logo: '/logo.svg',
    
    nav: [
      { text: 'Home', link: '/' },
      { text: 'Guide', link: '/guide/' },
      { text: 'Features', link: '/features/' },
      { text: 'Technical', link: '/technical/' },
      { text: 'Pages & Routing', link: '/routes/' },
      { text: 'API Reference', link: '/api/' }
    ],

    sidebar: {
      '/guide/': [
        {
          text: 'Introduction',
          items: [
            { text: 'What is TaskPilot?', link: '/guide/' },
            { text: 'Getting Started', link: '/guide/getting-started' },
            { text: 'Installation', link: '/guide/installation' }
          ]
        },
        {
          text: 'Development',
          items: [
            { text: 'Architecture', link: '/guide/architecture' },
            { text: 'Database Schema', link: '/guide/database-schema' },
            { text: 'API Routes Directory', link: '/guide/api-routes' },
            { text: 'Testing', link: '/guide/testing' }
          ]
        }
      ],
      '/features/': [
        {
          text: 'Features',
          items: [
            { text: 'Overview', link: '/features/' },
            { text: 'Workspaces & Multi-Tenancy', link: '/features/workspaces' },
            { text: 'Authentication & MFA', link: '/features/authentication' },
            { text: 'Kanban Boards', link: '/features/kanban-boards' },
            { text: 'Task Management', link: '/features/tasks' },
            { text: 'Collaboration Between Organizations', link: '/features/collaboration' },
            { text: 'Organization Statistics', link: '/features/organization-statistics' },
            { text: 'User & Company Profiles', link: '/features/profiles' },
            { text: 'Extended Subsystems', link: '/features/subsystems' }
          ]
        }
      ],
      '/routes/': [
        {
          text: 'App Router Pages',
          items: [
            { text: 'Routing Architecture', link: '/routes/' },
            { text: 'Authentication & Onboarding', link: '/routes/auth-and-onboarding' },
            { text: 'Boards & Workflow', link: '/routes/boards-and-workflow' },
            { text: 'Dashboard & Workload', link: '/routes/dashboard-and-workload' },
            { text: 'File Explorer & Storage', link: '/routes/file-explorer' },
            { text: 'Client Portal', link: '/routes/client-portal' },
            { text: 'Catalogue & Marketplace', link: '/routes/catalogue-and-marketplace' },
            { text: 'Reports & Analytics', link: '/routes/reports' },
            { text: 'Settings & Administration', link: '/routes/settings' }
          ]
        }
      ],
      '/api/': [
        {
          text: 'API Reference',
          items: [
            { text: 'API Catalog & Overview', link: '/api/' },
            { text: 'Authentication & Sessions', link: '/api/authentication' },
            { text: 'Workspaces & Context', link: '/api/workspaces' },
            { text: 'Organizations & Branches', link: '/api/organizations' },
            { text: 'Boards & Columns', link: '/api/boards' },
            { text: 'Tasks & Conversation v1', link: '/api/tasks' },
            { text: 'Collaboration', link: '/api/collaboration' },
            { text: 'Customers & Invitations', link: '/api/customers' },
            { text: 'Client Portal', link: '/api/portal' },
            { text: 'Credential Vault', link: '/api/credentials' },
            { text: 'Catalogue & Inventory', link: '/api/catalogue' },
            { text: 'Marketplace & Orders', link: '/api/marketplace' },
            { text: 'Reports Engine', link: '/api/reports' },
            { text: 'Storage & File Explorer', link: '/api/storage-files' },
            { text: 'Regulatory & Compliance', link: '/api/regulatory' },
            { text: 'Notifications', link: '/api/notifications' },
            { text: 'Scheduled Crons', link: '/api/crons' },
            { text: 'AI, Search & Utilities', link: '/api/ai-search-utils' }
          ]
        }
      ],
      '/technical/': [
        {
          text: 'Technical Documentation',
          items: [
            { text: 'Overview', link: '/technical/' },
            { text: 'Architecture', link: '/technical/architecture' },
            { text: 'Proxies & Integrations', link: '/technical/proxies' },
            { text: 'Database Design', link: '/technical/database' },
            { text: 'API Reference', link: '/technical/api' },
            { text: 'Security & Permissions', link: '/technical/security' },
            { text: 'Development Workflow', link: '/technical/development' }
          ]
        }
      ]
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/your-org/task-management' }
    ],

    search: {
      provider: 'local'
    },

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2024-present TaskPilot'
    }
  }
})

