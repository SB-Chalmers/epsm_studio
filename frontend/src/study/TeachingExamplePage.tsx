// SPDX-License-Identifier: MIT
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { studioClient } from '../data/client';
import { useStudio } from '../state/StudioContext';
import { EmptyState, Loading } from '../components/UI';
import { studyStore } from './studyStore';
import { openTeachingExample } from './teachingExample';

/**
 * /examples/renovation-packages: make (or find) the teaching example in the
 * signed-in account and open its study at Run and results.
 */
export function TeachingExamplePage() {
  const navigate = useNavigate();
  const { refresh } = useStudio();
  const [error, setError] = useState('');
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    openTeachingExample(studioClient, studyStore)
      .then(async ({ projectId, studyId }) => { await refresh(); navigate(`/projects/${projectId}/studies/${studyId}/results`, { replace: true }); })
      .catch(failure => setError(failure instanceof Error ? failure.message : String(failure)));
  }, [navigate, refresh]);
  if (error) return <EmptyState title="The teaching example could not be opened" action={<Link className="pc-button" to="/home">Back to home</Link>}>{error}</EmptyState>;
  return <Loading label="Setting up the teaching example…"/>;
}
