import { useState } from 'react'
import styled from 'styled-components'

const Picture = styled.picture`
    display: block;
    width: 100%;
    height: 100%;

    img {
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
`

/** Stands in for a missing cover: the title on a tint of the accent */
export const CoverTitle = styled.span`
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    padding: var(--space-xs);
    background: var(--accent-light);
    color: var(--text);
    font-family: var(--font-heading);
    font-size: 0.75rem;
    line-height: 1.3;
    text-align: center;
    overflow-wrap: anywhere;
`

/**
 * Cover of a classic from the catalogue. Fills its container.
 * @param {Object} props
 * @param {number} props.id - Gutenberg id
 * @param {string} props.title
 * @param {string} props.sizes - Rendered width, so the browser downloads no more than it needs
 */
export default function ClassicCover( { id, title, sizes } ) {

    const [ failed, set_failed ] = useState( false )
    const base = `/gutenberg_epubs/${ id }`

    if( failed ) return <CoverTitle>{ title }</CoverTitle>

    return <Picture>
        <source
            type="image/webp"
            srcSet={ `${ base }-xs.webp 64w, ${ base }-sm.webp 128w, ${ base }-md.webp 200w, ${ base }-lg.webp 400w` }
            sizes={ sizes }
        />
        <img src={ `${ base }.jpg` } alt={ title } loading="lazy" onError={ () => set_failed( true ) } />
    </Picture>

}
