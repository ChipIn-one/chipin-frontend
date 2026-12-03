import {
    Component,
    type ComponentType,
    type CSSProperties,
    lazy,
    type LazyExoticComponent,
    type ReactNode,
    Suspense,
    type SVGProps,
} from 'react';

import type { GroupType } from 'entities/groups';
import { toGroupType } from 'entities/groups';

import styles from './DefaultGroupCover.module.css';

type CoverArt = ComponentType<SVGProps<SVGSVGElement>>;

interface DefaultGroupCoverSource {
    /** The band role behind the art (illustrations.md §Color roles), a `--cp-*` name. */
    band: string;
    /** The art, its own lazy chunk: no cover lands in the main bundle. */
    load: () => Promise<{ default: CoverArt }>;
}

/** #1060: the #763 Mascot Covers, one per group type (`cover-<type>.svg`, `viewBox` 480 x 120). */
const DEFAULT_GROUP_COVERS: Readonly<Record<GroupType, DefaultGroupCoverSource>> = {
    TRIP: {
        band: '--cp-avatar-blue-surface',
        load: () => import('@chipin/tokens/assets/illustrations/cover-trip.svg?react'),
    },
    FLATMATES: {
        band: '--cp-avatar-amber-surface',
        load: () => import('@chipin/tokens/assets/illustrations/cover-flatmates.svg?react'),
    },
    COUPLE: {
        band: '--cp-avatar-violet-surface',
        load: () => import('@chipin/tokens/assets/illustrations/cover-couple.svg?react'),
    },
    EVENT: {
        band: '--cp-avatar-teal-surface',
        load: () => import('@chipin/tokens/assets/illustrations/cover-event.svg?react'),
    },
    TEAMS: {
        band: '--cp-accent-surface-strong',
        load: () => import('@chipin/tokens/assets/illustrations/cover-teams.svg?react'),
    },
    OTHER: {
        band: '--cp-fill-secondary',
        load: () => import('@chipin/tokens/assets/illustrations/cover-other.svg?react'),
    },
};

// `lazy` loads nothing until a cover of that type renders; each type then loads once.
const COVER_ART: Readonly<Record<GroupType, LazyExoticComponent<CoverArt>>> = {
    TRIP: lazy(DEFAULT_GROUP_COVERS.TRIP.load),
    FLATMATES: lazy(DEFAULT_GROUP_COVERS.FLATMATES.load),
    COUPLE: lazy(DEFAULT_GROUP_COVERS.COUPLE.load),
    EVENT: lazy(DEFAULT_GROUP_COVERS.EVENT.load),
    TEAMS: lazy(DEFAULT_GROUP_COVERS.TEAMS.load),
    OTHER: lazy(DEFAULT_GROUP_COVERS.OTHER.load),
};

interface ArtBoundaryState {
    hasFailed: boolean;
}

/**
 * GRP-019: a cover chunk that fails to load (a 404 after a deploy, offline before the precache)
 * drops only the art: the band stays and the page or the form around it keeps working.
 */
class ArtBoundary extends Component<{ children: ReactNode }, ArtBoundaryState> {
    state: ArtBoundaryState = { hasFailed: false };

    static getDerivedStateFromError(): ArtBoundaryState {
        return { hasFailed: true };
    }

    render() {
        return this.state.hasFailed ? null : this.props.children;
    }
}

interface DefaultGroupCoverProps {
    /** The group type (`GroupType`); a missing or unknown value (a newer server type) reads as OTHER. */
    type?: string | null;
    /** Sizes the band box (it fills its parent by default). */
    className?: string;
    /** Places the art box inside the band (it fills the band by default). */
    artClassName?: string;
}

/**
 * #1060: the default cover of a group type, shown while a group has no uploaded cover. The band
 * paints at once and stays the Suspense fallback, so nothing shifts while the art loads.
 * Decorative: the group name next to it carries the meaning. An uploaded cover always wins.
 */
const DefaultGroupCover = ({ type, className, artClassName }: DefaultGroupCoverProps) => {
    const coverType = toGroupType(type);
    const Art = COVER_ART[coverType];
    // The band role reaches the module as a local custom property.
    const bandStyle: CSSProperties & Record<'--_band', string> = {
        '--_band': `var(${DEFAULT_GROUP_COVERS[coverType].band})`,
    };

    return (
        <span
            className={[styles.root, className].filter(Boolean).join(' ')}
            style={bandStyle}
            data-cover-type={coverType}
            aria-hidden
        >
            <span className={[styles.art, artClassName].filter(Boolean).join(' ')}>
                <ArtBoundary key={coverType}>
                    <Suspense fallback={null}>
                        <Art
                            className={styles.svg}
                            aria-hidden="true"
                            focusable="false"
                            preserveAspectRatio="xMidYMin meet"
                        />
                    </Suspense>
                </ArtBoundary>
            </span>
        </span>
    );
};

export { DEFAULT_GROUP_COVERS, DefaultGroupCover, type DefaultGroupCoverProps };
