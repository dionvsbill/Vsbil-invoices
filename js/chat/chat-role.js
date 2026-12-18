export const roles = {
  superadmin: {
    canMassMessage: true,
    canDeleteGlobally: true,
    canEditMessages: true
  },
  moderator: {
    canMassMessage: false,
    canDeleteGlobally: false,
    canEditMessages: true
  },
  viewer: {
    canMassMessage: false,
    canDeleteGlobally: false,
    canEditMessages: false
  }
};

export function hasPermission(action, role) {
  return roles[role]?.[action] || false;
}
