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
            { text: 'API Routes', link: '/guide/api-routes' },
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
            { text: 'Authentication', link: '/features/authentication' },
            { text: 'Kanban Boards', link: '/features/kanban-boards' },
            { text: 'Task Management', link: '/features/tasks' },
            { text: 'User & Company Profiles', link: '/features/profiles' }
          ]
        }
      ],
      '/api/': [
        {
          text: 'API Reference',
          items: [
            { text: 'Overview', link: '/api/' },
            { text: 'Authentication', link: '/api/authentication' },
            { text: 'Workspaces', link: '/api/workspaces' },
            { text: 'Tasks', link: '/api/tasks' },
            { text: 'Organizations', link: '/api/organizations' }
          ]
        }
      ],
      '/technical/': [
        {
          text: 'Technical Documentation',
          items: [
            { text: 'Overview', link: '/technical/' },
            { text: 'Architecture', link: '/technical/architecture' },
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

