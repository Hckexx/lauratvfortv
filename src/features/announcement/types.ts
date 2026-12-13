export type AnnouncementType =
  | 'info'
  | 'warning'
  | 'maintenance';

export type AppAnnouncement = {
  id: string;
  title: string;
  message: string;
  type: AnnouncementType;
  maintenanceMode: boolean;
  createdAt: string;
  /** When maintenance is expected to end (ISO), if the owner set one. */
  endsAt: string | null;
};

export type AnnouncementGateState =
  | {
      status: 'checking';
    }
  | {
      status: 'ready';
      announcement: AppAnnouncement | null;
    }
  | {
      status: 'maintenance';
      announcement: AppAnnouncement;
    };