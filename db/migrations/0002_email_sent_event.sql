-- Candidate emails (other than "application received") are sent by an admin
-- from Bodhidesk. Each send is kept on the candidate's history.
ALTER TABLE application_events DROP CONSTRAINT application_events_type_check;
ALTER TABLE application_events ADD CONSTRAINT application_events_type_check CHECK (type IN
  ('applied', 'status_changed', 'note_added', 'note_deleted',
   'interview_scheduled', 'interview_updated', 'interview_outcome',
   'resume_deleted', 'email_sent'));
