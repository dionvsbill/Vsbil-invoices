// support-config.js
export const supportConfig = {
  // Chat settings
  chat: {
    aiEnabled: true,
    autoTransferThreshold: 5, // Messages before suggesting transfer
    transferKeywords: [
      'human', 'person', 'agent', 'real person',
      'urgent', 'emergency', 'critical',
      'manager', 'supervisor', 'escalate'
    ],
    responseDelay: 1000, // AI response delay in ms
    typingIndicatorDuration: 1500
  },
  
  // Ticket settings
  tickets: {
    priorities: ['low', 'medium', 'high', 'urgent'],
    categories: ['billing', 'technical', 'feature', 'account', 'other'],
    defaultPriority: 'medium',
    maxAttachments: 5,
    maxAttachmentSize: 10 * 1024 * 1024 // 10MB
  },
  
  // Premium support settings
  premium: {
    responseTime: '1 hour',
    features: [
      'Priority response',
      'Dedicated agent',
      'Phone support',
      'Screen sharing',
      '24/7 support',
      'Account manager'
    ]
  },
  
  // System status
  system: {
    checkInterval: 300000, // 5 minutes
    services: ['database', 'api', 'email', 'storage']
  },
  
  // File upload
  upload: {
    maxSize: 10 * 1024 * 1024, // 10MB
    allowedTypes: [
      'image/jpeg',
      'image/png',
      'image/gif',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'application/zip'
    ]
  },
  
  // Contact information
  contact: {
    phone: '+233 59 185 7827',
    alternatePhone: '+233 26 434 1778',
    email: 'support@vsbil.com',
    urgentEmail: 'urgent@vsbil.com',
    hours: 'Mon-Fri 9AM-6PM GMT'
  }
};