import {useEffect, useRef} from 'react';
import type {ProjectState} from './useProject';
import ProjectDock from './ProjectDock';
import ProjectMappings from './ProjectMappings';

/** Work area of the open file project. */
export default function ProjectWorkspace({project}: {project: ProjectState}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const {active, busy} = project;
  useEffect(() => {heading.current?.focus();}, [active?.file]);
  return active && <>
    <div className="workspace-heading"><h2 ref={heading} tabIndex={-1}>{active.source.name}</h2></div>
    {active.file.source.kind === 'local' && <ProjectMappings key={active.source.id} source={active.source} disabled={!!busy}
      apply={project.applyMapping}/>}
    <ProjectDock key={active.file.storage.key} project={active.data} source={active.source} workspace={active.workspace}
      change={project.change} suspended={!!busy} initial={active.initial} onSessionSettings={project.onSessionSettings}/>
  </>;
}
